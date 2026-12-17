import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { fail, lock, log, token, hash, enqueue } from './db.js'

export const duration = z.number().int().min(5).max(1440)
const spec = z
  .object({
    issue: z.number().int().positive().max(2147483647),
    paths: z.array(z.string().min(1).max(400)).min(1).max(80),
    ttl: duration.optional(),
    agent: z.uuid().optional(),
    requestKey: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,96}$/)
      .optional(),
  })
  .strict()
export function normalize(path) {
  if (
    path.trim() !== path ||
    /[\x00-\x1f\\:*?"<>|\x7f]/.test(path) ||
    path
      .replace(/\/$/, '')
      .split('/')
      .some((s) => !s || s === '.' || s === '..' || s.toLowerCase() === '.git')
  )
    fail(400, 'Use repository-relative paths. End folders with / and omit wildcards or ..')
  return path
}
// A path ending in a slash owns a tree. A file cannot coexist with a tree at the same path.
export function overlaps(a, b) {
  const key = (p) => p.normalize('NFC').toLowerCase().replace(/\/$/, '') + '/'
  return key(a).startsWith(key(b)) || key(b).startsWith(key(a))
}
export const covered = (paths, file) =>
  paths.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p))
export async function addAgent(db, repo, input) {
  const name = z
    .string()
    .trim()
    .min(1)
    .max(42)
    .regex(/^[\p{L}\p{N} ._-]+$/u)
    .parse(input.name)
  const key = 'rl_' + token()
  const agent = await db.one(
    'insert into agents(id,repo,name,secret) values($1,$2,$3,$4) returning id,name',
    [randomUUID(), repo, name, hash(key)],
  )
  await log(db, repo, 'agent', name + ' joined the repository')
  return { ...agent, key }
}
export async function revoke(db, repo, id) {
  await lock(db, repo)
  const a = await db.one(
    'update agents set revoked=true,secret=null where repo=$1 and id=$2 and not revoked returning name',
    [repo, z.uuid().parse(id)],
  )
  if (!a) fail(404, 'Agent unavailable')
  await db.all('update leases set released=now() where repo=$1 and agent=$2 and released is null', [
    repo,
    id,
  ])
  await log(db, repo, 'agent', a.name + ' revoked and leases released')
  if (repo !== 'demo') await enqueue(db, repo)
}
export async function reserve(db, repo, input, owner = null, renew = null) {
  const config = await lock(db, repo)
  if (config.paused) fail(423, 'New leases and renewals are paused')
  let old
  if (renew) {
    old = await db.one('select * from leases where repo=$1 and id=$2 and released is null', [
      repo,
      z.uuid().parse(renew),
    ])
    if (!old || (owner && old.agent !== owner)) fail(404, 'Lease unavailable')
    input = { agent: old.agent, paths: old.paths, issue: old.issue, ttl: input.ttl }
  }
  const data = spec.parse(input)
  if (owner && data.agent && owner !== data.agent) fail(403, 'Agent mismatch')
  const agent = owner || data.agent
  if (!agent) fail(400, 'Select an agent')
  const a = await db.one('select name from agents where id=$1 and repo=$2 and not revoked', [
    agent,
    repo,
  ])
  if (!a) fail(403, 'Unknown agent')
  const paths = [...new Set(data.paths.map(normalize))].sort()
  const hold = await db.one('select reason from holds where repo=$1 and issue=$2', [repo, data.issue])
  if (hold) fail(423, hold.reason)
  if (data.requestKey) {
    const prior = await db.one(
      `select *,expires>clock_timestamp() and released is null as active from leases where repo=$1 and agent=$2 and request_key=$3`,
      [repo, agent, data.requestKey],
    )
    if (prior) {
      if (
        !prior.active ||
        prior.issue !== data.issue ||
        JSON.stringify(prior.paths) !== JSON.stringify(paths)
      )
        fail(409, 'Request key already used')
      return { lease: prior }
    }
  }
  const active = await db.all(
    `select l.id,l.issue,l.paths,l.expires,a.name from leases l join agents a on a.id=l.agent
 where l.repo=$1 and l.released is null and l.expires>clock_timestamp()`,
    [repo],
  )
  const rules = await db.all('select * from rules where repo=$1', [repo])
  const hits = (paths, path) => paths.some((p) => overlaps(p, path))
  for (const l of active) {
    if (l.id === renew) continue
    const path = paths.find((p) => l.paths.some((q) => overlaps(p, q)))
    const rule = rules.find(
      (r) =>
        (hits(paths, r.first_path) && hits(l.paths, r.second_path)) ||
        (hits(paths, r.second_path) && hits(l.paths, r.first_path)),
    )
    if (!path && rule && l.issue !== data.issue) {
      const error = `${l.name} holds a related file. ${rule.first_path} and ${rule.second_path} were linked after ${rule.origin}.`
      await log(db, repo, 'collision', error)
      return { error, conflict: l }
    }
    if (l.issue === data.issue || path) {
      const error = `${l.name} already holds ${l.issue === data.issue ? 'issue #' + l.issue : path} for #${l.issue}`
      await log(db, repo, 'collision', a.name + ' stopped before editing. ' + error)
      return { error, conflict: l }
    }
  }
  const ttl = data.ttl || config.ttl
  const id = renew || randomUUID()
  const lease = renew
    ? await db.one(
        `update leases set expires=greatest(expires,clock_timestamp()+$1*interval '1 minute') where id=$2 returning *`,
        [ttl, id],
      )
    : await db.one(
        `insert into leases(id,repo,agent,issue,paths,branch,expires,request_key)
 values($1,$2,$3,$4,$5,$6,clock_timestamp()+$7*interval '1 minute',$8) returning *`,
        [
          id,
          repo,
          agent,
          data.issue,
          paths,
          `relay/${data.issue}-${id.slice(0, 12)}`,
          ttl,
          data.requestKey || null,
        ],
      )
  await db.all('update agents set seen=now() where id=$1', [agent])
  await log(
    db,
    repo,
    renew ? 'renew' : 'lease',
    `${a.name} ${renew ? 'renewed' : 'reserved'} ${paths[0]}${paths.length > 1 ? ' +' + (paths.length - 1) : ''} for #${data.issue}`,
  )
  return { lease }
}
export async function release(db, repo, id, owner = null) {
  await lock(db, repo)
  const l = await db.one(
    `update leases set released=clock_timestamp() where id=$1 and repo=$2 and ($3::uuid is null or agent=$3)
 and released is null returning issue`,
    [z.uuid().parse(id), repo, owner],
  )
  if (!l) fail(404, 'Lease unavailable')
  await log(db, repo, 'release', 'Released lease for #' + l.issue)
}
export async function snapshot(db, id) {
  const repo = await db.one('select * from repos where id=$1 and not disabled', [id])
  if (!repo) fail(404, 'Repository unavailable')
  const [agents, leases, pulls, events, jobs, series] = await Promise.all([
    db.all('select id,name,seen,revoked from agents where repo=$1 order by seen desc', [id]),
    db.all(
      `select l.*,a.name from leases l join agents a on l.agent=a.id where l.repo=$1 and released is null and expires>clock_timestamp() order by created desc`,
      [id],
    ),
    db.all('select * from pulls where repo=$1 order by updated desc,num desc', [id]),
    db.all('select * from events where repo=$1 order by at desc limit 300', [id]),
    db.all('select target,attempts,error,due,until_time from jobs where repo=$1', [id]),
    db.all(
      `select kind,floor(extract(epoch from (now()-at))/3600)::int as hour,count(*)::int as n from events where repo=$1 and at>now()-interval '24 hours' group by kind,hour`,
      [id],
    ),
  ])
  const usage = await db.one(
    "select calls from usage_daily where repo=$1 and day=(now() at time zone 'UTC')::date",
    [id],
  )
  const history = await db.all(
    `select n as bucket,count(distinct l.agent)::int as workers,count(l.id)::int as held
 from generate_series(0,11) as h(n)
 left join leases l on l.repo=$1 and l.created<=now()-n*interval '2 hours' and least(l.released,l.expires)>now()-n*interval '2 hours'
 group by n order by n desc`,
    [id],
  )
  const holds = await db.all('select * from holds where repo=$1 order by created desc', [id])
  const rules = await db.all('select * from rules where repo=$1 order by created desc', [id])
  return {
    repo,
    agents,
    leases,
    pulls,
    events,
    jobs,
    series,
    history,
    holds,
    rules,
    usage: { calls: usage?.calls || 0, limit: Number(process.env.DAILY_MODEL_CALLS || 100) },
  }
}
