import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { lock, fail, enqueue, log } from './db.js'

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
  await db.all('insert into holds(repo,num,branch,issue,reason,keep) values($1,$2,$3,$4,$5,$6)', [
    id,
    d.pause,
    stop.branch,
    stop.issue,
    reason,
    d.keep,
  ])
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
export async function resume(db, id, num, actor) {
  await lock(db, id)
  const r = await db.one('delete from holds where repo=$1 and num=$2 returning num', [
    id,
    z.coerce.number().int().positive().parse(num),
  ])
  if (!r) fail(404, 'No active pause')
  await db.all('delete from strikes where repo=$1 and num=$2', [id, num])
  await log(db, id, 'resume', actor + ' resumed #' + num)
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
  if (!lease || !['Overlap', 'Spec drift', 'Blocked', 'Verified'].includes(status)) return
  const counter = await db.one(
    `insert into strikes(repo,num,sha,status,count) values($1,$2,$3,$4,1)
 on conflict(repo,num) do update set sha=$3,status=$4,count=case
 when strikes.status<>$4 then 1 when strikes.sha=$3 then strikes.count else strikes.count+1 end returning count`,
    [id, pr.number, pr.head.sha, status],
  )
  if (counter.count >= 3 && status !== 'Verified') {
    const reason = `Three consecutive revisions failed with “${status}”. Stop retries until a maintainer resumes this PR.`
    const row = await db.one(
      `insert into holds(repo,num,branch,issue,reason) values($1,$2,$3,$4,$5)
  on conflict do nothing returning num`,
      [id, pr.number, pr.head.ref, lease.issue, reason],
    )
    if (row) await log(db, id, 'loop', 'Paused #' + pr.number + ' after three failing revisions')
  }
}
export async function instructions(db, agent) {
  const leases = await db.all(
    `select l.id,l.issue,l.branch,l.expires,l.paths,p.num,p.status,h.reason,h.keep,
 case when p.status='Changes requested' and h.num is null and l.released is null and l.expires>now()
 then jsonb_build_object('commit',p.sha,'reviewer',p.detail->'request'->>'actor','note',p.detail->'request'->>'note')
 end as feedback,
 case when h.num is not null then 'STOP' when l.expires<=now() or l.released is not null then 'RENEW_OR_RESERVE'
 when p.status='Verified' then 'WAIT_FOR_MERGE' when p.status in ('Verifying','Error','Needs review') then 'WAIT'
 when p.status='Overlap' then 'COORDINATE' when p.num is not null then 'REVIEW_FEEDBACK' else 'WORK' end as action
 from leases l left join pulls p on p.repo=l.repo and p.branch=l.branch
 left join holds h on h.repo=l.repo and h.branch=l.branch
 where l.agent=$1 and ((l.released is null and l.expires>now()) or p.num is not null or h.num is not null) order by l.created desc`,
    [agent],
  )
  const waiting = await db.all(
    "select id,issue,paths,expires,'WAIT' as action,'Waiting for a reservation' as reason from waitlist where agent=$1 and expires>clock_timestamp()",
    [agent],
  )
  return [...leases, ...waiting]
}
