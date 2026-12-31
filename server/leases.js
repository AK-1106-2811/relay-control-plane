import { annotate, claim, normalizeClaims, publish } from './intents.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { usage } from './meter.js'
import { z } from 'zod'
import { fail, lock, log, token, hash, enqueue } from './db.js'

export const duration = z.number().int().min(5).max(1440)
const spec = z
  .object({
    issue: z.number().int().positive().max(2147483647),
    paths: z.array(z.string().min(1).max(400)).min(1).max(80),
    ttl: duration.optional(),
    wait: z.boolean().optional(),
    claims: z.array(claim).min(1).max(20).optional(),
    section: z
      .string()
      .regex(/^[a-zA-Z_$][a-zA-Z0-9_$.-]{0,79}$/)
      .optional(),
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
const lifetime = z.union([z.literal(1), z.literal(24), z.literal(168), z.literal(720), z.null()])
const keyDeadline = "clock_timestamp()+$5::integer*interval '1 hour'"
export async function addAgent(db, repo, input, actor = 'Relay') {
  const { name, lifetimeHours } = z
    .object({
      name: z
        .string()
        .trim()
        .min(1)
        .max(42)
        .regex(/^[\p{L}\p{N} ._-]+$/u),
      lifetimeHours: lifetime.default(null),
    })
    .strict()
    .parse(input)
  const key = 'rl_' + token()
  const agent = await db.one(
    `insert into agents(id,repo,name,secret,key_expires) values($1,$2,$3,$4,${keyDeadline})
     returning id,name,key_expires,key_version`,
    [randomUUID(), repo, name, hash(key), lifetimeHours],
  )
  await log(
    db,
    repo,
    'agent',
    name + ' joined the repository. ' + actor + ' issued a key ' + describeLifetime(lifetimeHours),
  )
  return { ...agent, key }
}
const describeLifetime = (hours) =>
  hours ? 'for ' + hours + (hours === 1 ? ' hour' : ' hours') : 'without an expiry date'
export async function rotateKey(db, repo, id, input, actor) {
  const { version, lifetimeHours } = z
    .object({ version: z.number().int().positive().max(2147483647), lifetimeHours: lifetime })
    .strict()
    .parse(input)
  await lock(db, repo)
  const key = 'rl_' + token()
  const agent = await db.one(
    `update agents set secret=$3, key_version=key_version+1, last_contact=null, key_expires=${keyDeadline}
      where repo=$1 and id=$2 and key_version=$4 and not revoked and mcp_client is null
      returning id,name,key_expires,key_version`,
    [repo, z.uuid().parse(id), hash(key), version, lifetimeHours],
  )
  if (!agent) fail(409, 'Agent access changed. Reopen the agent to check its current key.')
  // Shorten live reservations and tickets if needed. A replacement never extends either.
  if (agent.key_expires) {
    await db.all(
      `update leases l set expires=a.key_expires from agents a where a.repo=$1 and a.id=$2
      and l.agent=a.id and l.released is null and l.expires>a.key_expires`,
      [repo, id],
    )
    await db.all(
      `update waitlist w set expires=a.key_expires from agents a where a.repo=$1 and a.id=$2
      and w.agent=a.id and w.expires>a.key_expires`,
      [repo, id],
    )
  }
  await log(
    db,
    repo,
    'agent',
    actor + ' replaced the key for ' + agent.name + ' ' + describeLifetime(lifetimeHours),
  )
  return { ...agent, key }
}
export async function revoke(db, repo, id) {
  await lock(db, repo)
  const a = await db.one(
    'update agents set revoked=true,secret=null where repo=$1 and id=$2 and not revoked returning name',
    [repo, z.uuid().parse(id)],
  )
  if (!a) fail(404, 'Agent unavailable')
  await db.all('delete from mcp_grants where agent=$1', [id])
  await db.all('update leases set released=now() where repo=$1 and agent=$2 and released is null', [
    repo,
    id,
  ])
  await db.all('delete from waitlist where repo=$1 and agent=$2', [repo, id])
  await handoff(db, repo)
  await log(db, repo, 'agent', a.name + ' revoked and leases released')
  if (repo !== 'demo') await enqueue(db, repo)
}
async function reservationConfig(db, repo, controlled) {
  const config = await lock(db, repo)
  if (config.managed_only && !controlled) fail(423, 'Managed runs only. Submit an intent for approval.')
  if (config.paused) fail(423, 'New leases and renewals are paused')
  return config
}
async function eligibleAgent(db, repo, agent) {
  const a = await db.one(
    'select name from agents where id=$1 and repo=$2 and not revoked and (key_expires is null or key_expires>clock_timestamp())',
    [agent, repo],
  )
  if (!a) fail(403, 'Agent unavailable or key expired')
  return a
}
function scope(data, controlled = false) {
  const paths = [...new Set(data.paths.map(normalize))].sort()
  if (data.section && (controlled || paths.length !== 1 || paths[0].endsWith('/')))
    fail(400, 'Separate sections require one ordinary file and an independent branch.')
  return paths
}
async function occupied(db, repo) {
  const active = await db.all(
    `select l.id,l.issue,l.paths,l.section,l.expires,l.intent,a.name from leases l join agents a on a.id=l.agent
 where l.repo=$1 and l.released is null and l.expires>clock_timestamp()`,
    [repo],
  )
  const rules = await db.all('select * from rules where repo=$1', [repo])
  return { active, rules }
}

async function pendingAfterHandoff(db, repo) {
  // A repository lock prevents a new waiter between this check and allocation.
  if (!(await db.one('select 1 from waitlist where repo=$1', [repo]))) return []
  await handoff(db, repo)
  return pending(db, repo)
}

const selection = z
  .object({
    requestKey: spec.shape.requestKey.unwrap(),
    ttl: duration.optional(),
    tasks: z
      .array(
        spec.pick({ issue: true, paths: true, section: true }).extend({
          claims: z.array(claim).min(1).max(20),
        }),
      )
      .min(1)
      .max(8),
  })
  .strict()

export function validateTasks(input) {
  const data = selection.parse(input)
  if (data.tasks.reduce((n, t) => n + t.paths.length, 0) > 80)
    fail(400, 'Provide at most 80 paths across all tasks.')
  const tasks = data.tasks.map((task) => ({
    ...task,
    paths: scope(task),
    claims: normalizeClaims(task.claims),
  }))
  if (new Set(tasks.map((t) => t.issue)).size !== tasks.length)
    fail(400, 'Provide distinct issues for independent work.')
  return { ...data, tasks }
}

// Pick one complete, independent issue under the ordinary repository lock.
// Never trim a blocked scope or create a second queue entry for a skipped task.
export async function reserveNext(db, repo, agent, input) {
  const data = validateTasks(input)
  const { tasks } = data
  const config = await reservationConfig(db, repo, false)
  const { name } = await eligibleAgent(db, repo, agent)
  // The colon is outside the namespace of ordinary reservation keys.
  const requestKey = 'next:' + data.requestKey
  const prior = await db.one(
    `select *,expires>clock_timestamp() and released is null as active
     from leases where repo=$1 and agent=$2 and request_key=$3 and not controlled`,
    [repo, agent, requestKey],
  )
  const held = await db.all('select issue from holds where repo=$1', [repo])
  const onHold = (task) => held.some((h) => h.issue === task.issue)
  let task, result
  if (prior) {
    task = tasks.find((t) => t.issue === prior.issue)
    if (
      !task ||
      !prior.active ||
      prior.intent_version !== 1 ||
      prior.section !== (task.section ?? null) ||
      JSON.stringify(prior.paths) !== JSON.stringify(task.paths)
    )
      fail(409, 'Request key already used')
    if (onHold(task)) fail(423, 'Assignment paused. Check status.', { action: 'STOP' })
    result = await withPlan(db, prior, task.claims)
  } else {
    const waiting = await pendingAfterHandoff(db, repo)
    const { active, rules } = await occupied(db, repo)
    const busy = [...active, ...waiting]
    const available = tasks.filter(
      (t) => !onHold(t) && !collision(busy, rules, t.issue, t.paths, null, t.section),
    )
    // Prefer useful independent work. If every file-free choice conflicts,
    // retain the first reservation and present the actionable coordination gate.
    task =
      available.find((t) => {
        const candidate = { id: 'candidate', issue: t.issue, intent: t.claims }
        annotate([...active, candidate], [candidate])
        return !candidate.alerts.length
      }) ?? available[0]
    // Commit any handoff to older waiters even when this caller gets no work.
    if (!task) return { error: 'No available task. Nothing reserved or queued.', action: 'WAIT' }
    result = await allocate(db, repo, { ...task, agent, name, requestKey, ttl: data.ttl || config.ttl })
  }
  const { lease, ...plan } = result
  const { id, branch, issue, paths, section, expires } = lease
  return { lease: { id, branch, issue, paths, section, expires }, ...plan }
}

// Acquisition, queued handoff and retry all use the same transaction-bound
// publisher. Never report a grant with an unpublished or stale plan.
async function withPlan(db, lease, claims) {
  if (!claims) return { lease }
  const plan = await publish(db, lease.repo, lease.agent, lease.id, { claims })
  return {
    lease: { ...lease, intent: plan.intent, intent_version: plan.intentVersion },
    intentVersion: plan.intentVersion,
    ...(plan.action && { action: plan.action, reason: plan.reason }),
    alerts: plan.alerts,
    moreAlerts: !!plan.moreAlerts,
  }
}

export async function reserve(db, repo, input, owner = null, renew = null, controlled = false) {
  const config = await reservationConfig(db, repo, controlled)
  let old
  if (renew) {
    if (input.claims !== undefined) fail(400, 'Update plans separately when renewing a reservation.')
    old = await db.one('select * from leases where repo=$1 and id=$2 and released is null', [
      repo,
      z.uuid().parse(renew),
    ])
    if (!old || (owner && old.agent !== owner)) fail(404, 'Lease unavailable')
    if (old.controlled) fail(423, 'Managed reservations have a fixed deadline.')
    input = {
      agent: old.agent,
      paths: old.paths,
      issue: old.issue,
      ttl: input.ttl,
      section: old.section ?? undefined,
    }
  }
  const data = spec.parse(input)
  if (data.claims) {
    if (controlled) fail(400, 'Only ordinary reservations can declare a plan.')
    data.claims = normalizeClaims(data.claims)
  }
  const waiting = await pendingAfterHandoff(db, repo)
  if (owner && data.agent && owner !== data.agent) fail(403, 'Agent mismatch')
  const agent = owner || data.agent
  if (!agent) fail(400, 'Select an agent')
  const a = await eligibleAgent(db, repo, agent)
  const paths = scope(data, controlled)
  const hold = await db.one('select reason from holds where repo=$1 and issue=$2', [repo, data.issue])
  if (hold) fail(423, hold.reason)
  if (data.requestKey) {
    const prior = await db.one(
      `select *,expires>clock_timestamp() and released is null as active from leases where repo=$1 and agent=$2 and request_key=$3 and not controlled`,
      [repo, agent, data.requestKey],
    )
    if (prior) {
      if (!data.claims && prior.issue_inferred) data.claims = prior.intent
      if (
        !prior.active ||
        prior.intent_version !== (data.claims ? 1 : 0) ||
        prior.section !== (data.section ?? null) ||
        prior.issue !== data.issue ||
        JSON.stringify(prior.paths) !== JSON.stringify(paths)
      )
        fail(409, 'Request key already used')
      return withPlan(db, prior, data.claims)
    }
  }

  const prior = waiting.find((w) => w.agent === agent)
  if (prior && (data.wait || (data.requestKey && prior.request_key === data.requestKey))) {
    if (
      prior.issue !== data.issue ||
      !isDeepStrictEqual(prior.claims, data.claims ?? null) ||
      prior.section !== (data.section ?? null) ||
      JSON.stringify(paths) !== JSON.stringify(prior.paths) ||
      prior.request_key !== (data.requestKey ?? null)
    )
      fail(409, 'This agent already has a waiting request. Cancel it before joining another queue.')
    return { waiting: prior, action: 'WAIT' }
  }
  const { active, rules } = await occupied(db, repo)

  const liveRenewal = renew && active.some((l) => l.id === renew)
  const hit = collision(active, rules, data.issue, paths, renew, data.section)
  const earlier = !liveRenewal && collision(waiting, rules, data.issue, paths, null, data.section)
  if (hit || earlier) {
    const { error, conflict } = hit || earlier
    if (data.wait) {
      if (waiting.length >= 64) fail(409, 'The repository waiting list is full.')
      await db.all('delete from waitlist where repo=$1 and agent=$2 and expires<=clock_timestamp()', [
        repo,
        agent,
      ])
      const row = await db.one(
        `insert into waitlist(id,repo,agent,issue,paths,ttl,request_key,section,claims,expires)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,least(clock_timestamp()+interval '2 hours',
         (select key_expires from agents where id=$3))) returning *`,
        [
          randomUUID(),
          repo,
          agent,
          data.issue,
          paths,
          data.ttl || config.ttl,
          data.requestKey ?? null,
          data.section ?? null,
          data.claims ? JSON.stringify(data.claims) : null,
        ],
      )
      await log(db, repo, 'queue', a.name + ' joined the waiting list for #' + data.issue)
      return { waiting: row, action: 'WAIT' }
    }
    await log(db, repo, 'collision', a.name + ' stopped before editing. ' + error)
    return {
      error: hit ? error : 'An earlier request is waiting for this scope.',
      action: 'COORDINATE',
      reason: conflict.issue === data.issue ? 'issue_in_progress' : 'scope_in_use',
      conflict: {
        id: conflict.id,
        name: conflict.name,
        issue: conflict.issue,
        paths: conflict.paths,
        section: conflict.section,
        expires: conflict.expires,
      },
    }
  }
  return allocate(
    db,
    repo,
    { ...data, agent, paths, name: a.name, ttl: data.ttl || config.ttl },
    renew,
    controlled,
  )
}

function collision(active, rules, issue, paths, renew, section) {
  const hits = (paths, path) => paths.some((p) => overlaps(p, path))
  for (const l of active) {
    if (l.id === renew) continue
    const path = paths.find((p) => l.paths.some((q) => overlaps(p, q)))
    const rule = rules.find(
      (r) =>
        (hits(paths, r.first_path) && hits(l.paths, r.second_path)) ||
        (hits(paths, r.second_path) && hits(l.paths, r.first_path)),
    )
    if (rule && l.issue !== issue) {
      const error = `${l.name} holds a related file. ${rule.first_path} and ${rule.second_path} were linked after ${rule.origin}.`
      return { error, conflict: l }
    }
    if (
      l.issue !== issue &&
      path &&
      path === l.paths[0] &&
      section &&
      l.section &&
      section.toLowerCase() !== l.section.toLowerCase()
    )
      continue
    if (l.issue === issue || path) {
      const error = `${l.name} already holds ${l.issue === issue ? 'issue #' + l.issue : path} for #${l.issue}`
      return { error, conflict: l }
    }
  }
}
async function allocate(
  db,
  repo,
  { agent, name, issue, paths, ttl, requestKey, ticket, section, claims },
  renew,
  controlled = false,
) {
  const id = renew || ticket || randomUUID()
  const lease = renew
    ? await db.one(
        `update leases set intent=case when expires>statement_timestamp() then intent end,
          intent_version=intent_version + case when expires<=statement_timestamp() then 1 else 0 end,
          expires=least(greatest(expires,clock_timestamp()+$1*interval '1 minute'),
          (select key_expires from agents where id=leases.agent)) where id=$2 returning *`,
        [ttl, id],
      )
    : await db.one(
        `insert into leases(id,repo,agent,issue,paths,branch,expires,request_key,section)
 values($1,$2,$3,$4,$5,$6,least(clock_timestamp()+$7*interval '1 minute',
   (select key_expires from agents where id=$3)),$8,$9) returning *`,
        [
          id,
          repo,
          agent,
          issue,
          paths,
          `relay/${issue}-${id.slice(0, 12)}`,
          ttl,
          requestKey || null,
          section ?? null,
        ],
      )
  await db.all('update agents set seen=now() where id=$1', [agent])
  await log(
    db,
    repo,
    renew ? 'renew' : 'lease',
    `${name} ${renew ? 'renewed' : 'reserved'} ${paths[0]}${paths.length > 1 ? ' +' + (paths.length - 1) : ''} for #${issue}`,
  )
  if (!renew && !claims && !controlled) {
    const inferred = await db.one(
      "select claims from issue_plans where repo=$1 and issue=$2 and at>now()-interval '30 days'",
      [repo, issue],
    )
    if (inferred?.claims) {
      claims = inferred.claims
      lease.issue_inferred = true
      await db.all('update leases set issue_inferred=true where id=$1', [lease.id])
      await log(
        db,
        repo,
        'lease',
        'Inferred a plan for #' +
          issue +
          ' from its GitHub issue title. Check the planned resource before editing.',
      )
    }
  }
  return withPlan(db, lease, claims)
}

const pending = (db, repo) =>
  db.all(
    `select w.*,a.name from waitlist w join agents a on a.id=w.agent
 where w.repo=$1 and not a.revoked and w.expires>clock_timestamp() order by w.created,w.id`,
    [repo],
  )

// Caller holds the repository row lock. Older waiting entries also block later
// claims on the same issue, linked paths or folders, without stopping other work.
export async function handoff(db, repo) {
  const config = await lock(db, repo)
  await db.all('delete from waitlist where repo=$1 and expires<=clock_timestamp()', [repo])
  const queue = await pending(db, repo)
  if (config.paused || !queue.length) return
  const { active, rules } = await occupied(db, repo)

  const held = await db.all('select issue from holds where repo=$1', [repo])
  for (const w of queue) {
    if (held.some((h) => h.issue === w.issue)) continue
    if (!collision(active, rules, w.issue, w.paths, null, w.section)) {
      await allocate(db, repo, { ...w, ticket: w.id, requestKey: w.request_key })
      await db.all('delete from waitlist where id=$1', [w.id])
      await log(db, repo, 'handoff', w.name + ' received the reservation for #' + w.issue)
    }
    active.push(w)
  }
}
export async function cancelWait(db, repo, id, owner = null) {
  await lock(db, repo)
  const row = await db.one(
    'delete from waitlist where repo=$1 and id=$2 and ($3::uuid is null or agent=$3) returning issue',
    [repo, z.uuid().parse(id), owner],
  )
  if (!row) fail(404, 'Request is no longer waiting. Check active leases.')
  await log(db, repo, 'queue', 'Cancelled waiting request for #' + row.issue)
  await handoff(db, repo)
}

export async function promoteDue(db) {
  const { sweepRuns } = await import('./runs.js')
  await sweepRuns(db)
  const rows = await db.all(`select repo from waitlist union
    select repo from agents where secret is not null and key_expires<=now()`)
  for (const { repo } of rows) {
    await db.tx(async (t) => {
      if (
        await t.one('select id from repos where id=$1 and not disabled for update skip locked', [repo])
      ) {
        const expired = await t.all(
          `update agents set secret=null where repo=$1
          and secret is not null and key_expires<=clock_timestamp() returning name`,
          [repo],
        )
        for (const a of expired) await log(t, repo, 'agent', 'Key expired for ' + a.name)
        await handoff(t, repo)
      }
    })
  }
}

export function queueTimer(db) {
  let working
  const timer = setInterval(() => {
    if (!working)
      working = promoteDue(db)
        .catch((e) => console.error('Queue handoff failed', e.code))
        .finally(() => {
          working = null
        })
  }, 30000)
  timer.unref()
  return async () => {
    clearInterval(timer)
    await working
  }
}

export async function release(db, repo, id, owner = null) {
  await lock(db, repo)
  const l = await db.one(
    `update leases set released=clock_timestamp() where id=$1 and repo=$2 and ($3::uuid is null or agent=$3)
 and released is null and not controlled returning issue`,
    [z.uuid().parse(id), repo, owner],
  )
  if (!l) fail(404, 'Lease unavailable. End managed work from Runs.')
  await log(db, repo, 'release', 'Released lease for #' + l.issue)
  await handoff(db, repo)
}
export async function snapshot(db, id, compact = false) {
  const repo = await db.one(
    `select r.*,g.retry_at as github_retry_at from repos r
    left join github_limits g on g.installation=r.installation and g.retry_at>now()
    where r.id=$1 and not disabled`,
    [id],
  )
  if (!repo) fail(404, 'Repository unavailable')
  // A dashboard snapshot can run on one transaction-bound PostgreSQL client.
  const agents = await db.all(
    `select id,name,seen,revoked,last_contact,key_version,key_expires,mcp_client,
      mcp_client is not null and not exists(select 1 from mcp_grants g where g.agent=agents.id
        and (g.access_hash is not null or g.code_until>clock_timestamp())) as disconnected,
      key_expires is not null and key_expires<=clock_timestamp() as expired from agents where repo=$1 order by seen desc`,
    [id],
  )
  const leases = await db.all(
    `select l.*,a.name from leases l join agents a on l.agent=a.id where l.repo=$1 and released is null and expires>clock_timestamp() order by created desc`,
    [id],
  )
  const pulls = await db.all('select * from pulls where repo=$1 order by updated desc,num desc', [id])
  const events = await db.all(
    compact
      ? 'select e.id::text as id from events e where repo=$1 order by e.id desc limit 1'
      : 'select * from events where repo=$1 order by at desc,id desc limit 300',
    [id],
  )
  const jobs = await db.all(
    `select target,attempts,error,due,until_time,
      owner is not null and until_time>=now() as running,
      owner is not null and until_time<now() as abandoned,
      owner is null and due<now()-interval '2 minutes' as overdue
      from jobs where repo=$1 order by due,target`,
    [id],
  )
  const series = await db.all(
    `select kind,floor(extract(epoch from (now()-at))/3600)::int as hour,count(*)::int as n from events where repo=$1 and at>now()-interval '24 hours' group by kind,hour`,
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
    leases: annotate(leases),
    watchReports: await db.all(
      `select a.name,w.at,w.failed,w.message from watch_reports w
      join agents a on a.repo=w.repo and a.id=w.agent
      where w.repo=$1 and not a.revoked and w.at>now()-interval '30 days'
      order by w.at desc`,
      [id],
    ),
    waiting: await pending(db, id),
    pulls,
    events,
    jobs,
    series,
    history,
    holds,
    rules,
    usage: await usage(db, repo),
  }
}
