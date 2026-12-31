import { withAlerts } from './intents.js'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { lock, fail, enqueue, log, hash } from './db.js'
import { covered, normalize, handoff } from './leases.js'

const choice = z.object({
  keep: z.number().int().positive(),
  pause: z.number().int().positive(),
  keepSha: z.string(),
  pauseSha: z.string(),
  pair: z.tuple([z.string(), z.string()]).optional(),
})
export async function decide(db, id, data, actor) {
  const d = choice.parse(data)
  await lock(db, id)
  const rows = await db.all('select * from pulls where repo=$1 and num in ($2,$3) for update', [
    id,
    d.keep,
    d.pause,
  ])
  const keep = rows.find((r) => r.num === d.keep),
    stop = rows.find((r) => r.num === d.pause)
  if (
    rows.length !== 2 ||
    keep.sha !== d.keepSha ||
    stop.sha !== d.pauseSha ||
    [keep, stop].some((p) => p.status === 'Verifying')
  )
    fail(409, 'Review changed. Reopen the latest comparison.')
  const linked = (a, b) => a.detail.conflicts?.some((x) => x.number === b.num)
  if (!linked(keep, stop) && !linked(stop, keep)) fail(409, 'This conflict has changed.')
  if (
    !stop.issue ||
    !(await db.one('select id from leases where repo=$1 and branch=$2', [id, stop.branch]))
  )
    fail(409, 'Only managed work can be paused.')
  if (
    await db.one('select num from holds where repo=$1 and (num in ($2,$3) or keep=$3)', [
      id,
      d.keep,
      d.pause,
    ])
  )
    fail(409, 'A decision already affects this work. Resume it before changing course.')
  const reason = `Pause #${d.pause}. Coordinate with #${d.keep} before resuming. Preserve unique tests and requirements from #${stop.issue}.`
  await db.all(
    'insert into holds(repo,num,branch,issue,reason,keep,pause_sha) values($1,$2,$3,$4,$5,$6,$7)',
    [id, d.pause, stop.branch, stop.issue, reason, d.keep, stop.sha],
  )
  if (d.pair) {
    const [a, b] = d.pair
    if (
      !keep.detail.files.includes(a) ||
      !stop.detail.files.includes(b) ||
      a === b ||
      a.length > 400 ||
      b.length > 400
    )
      fail(400, 'Choose distinct files from the two pull requests.')
    await db.all(
      `insert into rules(id,repo,first_path,second_path,origin) values($1,$2,$3,$4,$5)
  on conflict(repo,first_path,second_path) do nothing`,
      [randomUUID(), id, ...[a, b].sort(), `#${d.keep} and #${d.pause}`],
    )
  }
  await log(
    db,
    id,
    'handoff',
    actor + ' paused #' + d.pause + ' in favor of #' + d.keep + (d.pair ? ' and linked two paths' : ''),
  )
  if (id !== 'demo') await enqueue(db, id)
}
export async function resume(db, id, num, actor, pauseId) {
  await lock(db, id)
  const r = await db.one('delete from holds where repo=$1 and num=$2 and pause_id=$3 returning num', [
    id,
    z.coerce.number().int().positive().parse(num),
    z.uuid().parse(pauseId),
  ])
  if (!r) fail(409, 'Pause changed. Refresh and review the current pause.')
  await db.all('delete from strikes where repo=$1 and num=$2', [id, num])
  await log(db, id, 'resume', actor + ' resumed #' + num)
  await handoff(db, id)
  if (id !== 'demo') await enqueue(db, id)
}
export async function removeRule(db, id, rule, actor) {
  await lock(db, id)
  const result = await db.one('delete from rules where id=$1 and repo=$2 returning origin', [
    z.uuid().parse(rule),
    id,
  ])
  if (!result) fail(404, 'Rule unavailable')
  await log(db, id, 'rule', actor + ' removed path rule from ' + result.origin)
}
// Count distinct failing commits. Webhook retries and verifier outages never count.
export async function recordReview(db, id, pr, lease, status) {
  if (!lease) return
  // Iterating on a draft is expected. Pending reviews also interrupt a
  // sequence of failures. Never silently remove a maintainer's existing hold.
  if (pr.draft || status === 'Needs review' || status === 'Changes requested') {
    await db.all('delete from strikes where repo=$1 and num=$2', [id, pr.number])
    return
  }
  if (!['Overlap', 'Spec drift', 'Blocked', 'Verified'].includes(status)) return
  const counter = await db.one(
    `insert into strikes(repo,num,sha,status,count) values($1,$2,$3,$4,1)
 on conflict(repo,num) do update set sha=$3,status=$4,count=case
 when strikes.status<>$4 then 1 when strikes.sha=$3 then strikes.count else strikes.count+1 end returning count`,
    [id, pr.number, pr.head.sha, status],
  )
  if (counter.count >= 3 && status !== 'Verified') {
    const reason = `Three consecutive revisions failed with “${status}”. Stop retries until a maintainer resumes this PR.`
    const row = await db.one(
      `insert into holds(repo,num,branch,issue,reason,pause_sha) values($1,$2,$3,$4,$5,$6)
  on conflict do nothing returning num`,
      [id, pr.number, pr.head.ref, lease.issue, reason, pr.head.sha],
    )
    if (row) await log(db, id, 'loop', 'Paused #' + pr.number + ' after three failing revisions')
  }
}
// A later assignment for the same issue must also observe a pause, even
// when the original branch's reservation has already expired.
const affected = `h.repo=l.repo and (h.branch=l.branch or
  (h.issue=l.issue and l.released is null and l.expires>clock_timestamp()))`

export async function acknowledge(db, repo, agent, leaseId, input) {
  const { pauseId } = z.object({ pauseId: z.uuid() }).strict().parse(input)
  await lock(db, repo)
  const row = await db.one(
    `select h.num,l.id,h.receipts->l.id::text as receipt,a.name
    from leases l join agents a on a.id=l.agent join holds h on ${affected}
    where l.repo=$1 and l.agent=$2 and l.id=$3 and h.pause_id=$4`,
    [repo, agent, z.uuid().parse(leaseId), pauseId],
  )
  if (!row) fail(409, 'Pause is no longer current for this reservation. Read status again.')
  if (row.receipt) return { action: 'STOP', pauseId, acknowledgedAt: row.receipt.at }
  const saved = await db.one(
    `update holds set receipts=receipts ||
    jsonb_build_object($3::text,jsonb_build_object('name',$4::text,'at',clock_timestamp()))
    where repo=$1 and pause_id=$2 returning receipts->$3::text as receipt`,
    [repo, pauseId, row.id, row.name],
  )
  await log(db, repo, 'handoff', row.name + ' acknowledged the pause on #' + row.num)
  return { action: 'STOP', pauseId, acknowledgedAt: saved.receipt.at }
}

export async function instructions(db, agent, leaseId = null) {
  const leases = await db.all(
    `select l.id,l.issue,l.branch,l.expires,l.paths,l.section,l.intent is not null as planned,l.intent_version as "intentVersion",p.num,p.status,coalesce(h.reason,p.detail->>'reason') as reason,h.keep,
 p.detail->'conflicts' as conflicts,
 h.pause_id as "pauseId",h.receipts->l.id::text->>'at' as "acknowledgedAt",
 p.sha as commit,p.detail->>'digest' as digest,p.detail->'request'->>'id' as request_id,
 case when p.status='Changes requested' and h.num is null and l.released is null and l.expires>clock_timestamp()
 then jsonb_build_object('commit',p.sha,'reviewer',p.detail->'request'->>'actor','note',p.detail->'request'->>'note')
 end as feedback,
 case when h.num is not null then 'STOP' when l.controlled then 'MANAGED' when l.expires<=clock_timestamp() or l.released is not null then 'RENEW_OR_RESERVE'
 when p.detail->>'paused'='true' then 'WAIT'
 when p.status='Verified' then 'WAIT_FOR_MERGE' when p.status in ('Verifying','Error','Needs review') then 'WAIT'
 when p.status='Overlap' then 'COORDINATE' when p.num is null then 'WORK'
 when p.status in ('Changes requested','Blocked','Spec drift') then 'REVIEW_FEEDBACK' else 'WAIT' end as action
 from leases l left join pulls p on p.repo=l.repo and p.branch=l.branch
 left join holds h on ${affected}
 where l.agent=$1 and ($2::uuid is null or l.id=$2) and ((l.released is null and l.expires>clock_timestamp()) or p.num is not null or h.num is not null) order by l.created desc`,
    [agent, leaseId],
  )
  const tasks = leases.map(({ digest, request_id, conflicts, ...task }) => {
    if (Array.isArray(conflicts) && conflicts.length)
      task.conflicts = conflicts.map(({ number, relation, evidence }) => ({
        number,
        relation,
        evidence,
      }))
    if (task.action === 'REVIEW_FEEDBACK' && task.commit && digest)
      task.reviewId = hash(
        JSON.stringify([task.id, task.num, task.commit, task.status, digest, request_id]),
      )
    return task
  })
  const planned = tasks.filter((task) => task.planned)
  for (const task of tasks) delete task.planned
  await withAlerts(db, agent, planned)
  if (leaseId && tasks.length) return tasks
  const waiting = await db.all(
    "select id,issue,paths,section,expires,'WAIT' as action,'Waiting for a reservation' as reason from waitlist where agent=$1 and expires>clock_timestamp() and ($2::uuid is null or id=$2)",
    [agent, leaseId],
  )
  return [...tasks, ...waiting]
}

const checkInput = z
  .object({
    branch: z.string().min(1).max(400),
    paths: z.array(z.string().min(1).max(400)).min(1).max(500),
    reviewed: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .strict()
export async function checkWork(db, agent, id, input) {
  const { branch, paths, reviewed } = checkInput.parse(input)
  const rows = await instructions(db, agent, z.uuid().parse(id))
  if (!rows.length) fail(404, 'No current reservation for this agent. Read status again.')
  const pause = rows.find((r) => r.action === 'STOP')
  if (pause)
    fail(423, pause.reason, { action: 'STOP', pauseId: pause.pauseId, conflicts: pause.conflicts })
  if (rows.length !== 1)
    fail(409, 'Multiple proposals share the reservation. Coordinate before editing.')
  const [row] = rows
  if (row.action === 'COORDINATE')
    fail(409, row.reason || 'Compare the competing proposals and coordinate before editing.', {
      allowed: false,
      action: row.action,
      num: row.num,
      conflicts: row.conflicts,
      alerts: row.alerts,
      moreAlerts: !!row.moreAlerts,
    })
  if (row.action === 'REVIEW_FEEDBACK') {
    if (
      await db.one(
        `select 1 from jobs j join leases l on l.repo=j.repo
      where l.id=$1 and j.target='sync'`,
        [row.id],
      )
    )
      fail(423, 'A review update is pending. Check again after it finishes.', { action: 'WAIT' })
    if (!row.reviewId || reviewed !== row.reviewId)
      fail(409, 'Read the latest review and check its revision before retrying.', { action: row.action })
  } else if (row.action !== 'WORK' || reviewed) {
    fail(423, row.reason || 'Read the current assignment before editing.', {
      action: row.action,
      conflicts: row.conflicts,
    })
  }
  if (row.branch !== branch) fail(409, 'Use the assigned branch.')
  for (const path of paths) {
    if (normalize(path).endsWith('/') || !covered(row.paths, path))
      fail(409, 'Check individual files within the reserved paths.')
  }
  return {
    allowed: true,
    action: row.action,
    id: row.id,
    branch,
    expires: row.expires,
    ...(row.alerts && { alerts: row.alerts, moreAlerts: !!row.moreAlerts }),
  }
}
