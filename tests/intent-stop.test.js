import test from 'node:test'
import assert from 'node:assert/strict'
import { connect } from './database.js'
import { addAgent, release, reserve, snapshot } from '../server/leases.js'
import { publish } from '../server/intents.js'
import { checkWork, instructions } from '../server/conflicts.js'

const claims = (op) => [{ kind: 'rule', key: 'relay_audit.clamp', op }]
async function fixture(t) {
  const db = await connect()
  t.after(() => db.close())
  await db.all("insert into repos(id,name) values('9','shop')")
  const agents = []
  for (const name of ['First', 'Second', 'Third']) agents.push((await addAgent(db, '9', { name })).id)
  const take = (issue, op, path = issue + '.js') =>
    db.tx((tx) =>
      reserve(
        tx,
        '9',
        { issue, paths: [path], requestKey: 'task' + issue, wait: true, claims: op && claims(op) },
        agents[issue - 1],
      ),
    )
  const drop = (l) => db.tx((tx) => release(tx, '9', l.id, l.agent))
  const plan = (l, op, intentVersion) =>
    db.tx((tx) => publish(tx, '9', l.agent, l.id, { claims: claims(op), intentVersion }))
  const status = async (l) => (await instructions(db, l.agent, l.id))[0]
  const check = (l, reviewed) =>
    checkWork(db, l.agent, l.id, { branch: l.branch, paths: l.paths, reviewed })
  const receipts = async () => (await snapshot(db, '9')).events.filter((e) => e.kind === 'collision')
  return { db, take, drop, plan, status, check, receipts }
}

test('both sides stop, retries and polling leave one activity record that survives release', async (t) => {
  const { take, drop, status, check, receipts } = await fixture(t)
  const { lease: a } = await take(1, 'remove')
  const { lease: b, action, reason } = await take(2, 'use')
  assert.equal(action, 'COORDINATE')
  assert.match(reason, /replacement before removal/)
  assert.equal((await take(2, 'use')).lease.id, b.id)
  await assert.rejects(take(2, 'add'), { status: 409 })
  await assert.rejects(take(2), { status: 409 })
  for (const l of [a, b]) {
    const row = await status(l)
    assert.equal(row.action, 'COORDINATE')
    await assert.rejects(check(l), (err) => {
      assert.equal(err.status, 409)
      assert.equal(err.extra.allowed, false)
      assert.deepEqual(err.extra.alerts, row.alerts)
      return true
    })
  }
  await drop(a)
  assert.equal((await check(b)).allowed, true)
  const events = await receipts()
  assert.equal(events.length, 1)
  assert.match(events[0].message, /#2 .*use rule relay_audit.clamp.*#1 .*remove rule/)
})

test('queued plans take effect at handoff only, reject changed retries and unblock after correction', async (t) => {
  const { take, drop, plan, status, check } = await fixture(t)
  const { lease: a } = await take(1, 'remove')
  const { lease: owner } = await take(2)
  const queued = await take(3, 'use', '2.js')
  assert.equal(queued.action, 'WAIT')
  assert.equal((await take(3, 'use', '2.js')).waiting.id, queued.waiting.id)
  await assert.rejects(take(3, 'change', '2.js'), { status: 409 })
  assert.equal((await check(a)).allowed, true)
  await drop(owner)
  const { lease: b, action } = await take(3, 'use', '2.js')
  assert.equal(b.id, queued.waiting.id)
  assert.equal(action, 'COORDINATE')
  assert.equal((await status(a)).action, 'COORDINATE')
  await plan(a, 'use', 1)
  assert.equal((await check(b)).allowed, true)
  assert.equal((await status(a)).action, 'WORK')
})

test('review receipts cannot bypass collisions, holds take priority, PR evidence reaches agents', async (t) => {
  const { db, take, drop, status, check } = await fixture(t)
  const { lease: a } = await take(1, 'remove')
  const conflicts = [{ number: 52, relation: 'duplicate', evidence: 'Compare a.js and b.js.' }]
  await db.all(
    "insert into pulls(repo,num,branch,issue,sha,status,detail) values('9',51,$1,1,'head','Blocked',$2)",
    [a.branch, JSON.stringify({ digest: 'digest' })],
  )
  const { reviewId } = await status(a)
  assert.ok(reviewId)
  const { lease: b } = await take(2, 'use')
  await assert.rejects(check(a, reviewId), /Plan conflict/)
  await db.all("insert into holds(repo,num,issue,reason) values('9',51,1,'hold')")
  assert.equal((await status(a)).action, 'STOP')
  await assert.rejects(check(a), { status: 423 })
  await db.all("delete from holds where repo='9'")
  await drop(b)
  assert.equal((await check(a, reviewId)).allowed, true)
  await db.all("update pulls set status='Overlap',detail=$1 where repo='9'", [
    JSON.stringify({ reason: 'Compare both PRs', conflicts }),
  ])
  assert.deepEqual((await status(a)).conflicts, conflicts)
  await assert.rejects(check(a), (err) => {
    assert.equal(err.extra.action, 'COORDINATE')
    assert.deepEqual(err.extra.conflicts, conflicts)
    assert.match(err.message, /Compare both PRs/)
    return true
  })
})
