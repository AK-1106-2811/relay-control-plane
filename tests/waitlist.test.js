import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connect } from '../server/db.js'
import { addAgent, reserve, release, cancelWait, promoteDue, revoke } from '../server/leases.js'
import { instructions } from '../server/conflicts.js'

test('FIFO handoff is scoped, cancellable and rechecks permissions on expiry and release', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  const repo = '7'
  await db.all("insert into repos(id,name) values('7','shop/app'),('8','other/app')")
  const agents = []
  for (const name of ['First', 'Blue', 'Gold', 'Other'])
    agents.push((await addAgent(db, repo, { name })).id)
  const request = (n, paths, wait = true) =>
    db.tx((tx) => reserve(tx, repo, { issue: n + 1, paths, wait, requestKey: 'r' + n }, agents[n]))
  const free = (id) => db.tx((tx) => release(tx, repo, id))
  const cancel = (id, n) => db.tx((tx) => cancelWait(tx, repo, id, agents[n]))
  const first = await request(0, ['src/'])
  const blue = await request(1, ['SRC/a', 'tests/a'])
  const gold = await request(2, ['tests/a'])
  const other = await request(3, ['docs/'])
  assert.ok(other.lease)
  assert.equal(blue.action, 'WAIT')
  assert.equal(gold.action, 'WAIT')
  assert.equal((await request(2, ['tests/a'])).waiting.id, gold.waiting.id)
  assert.equal((await instructions(db, agents[1]))[0].action, 'WAIT')
  await assert.rejects(cancel(gold.waiting.id, 1), /no longer waiting/)
  await db.all("update repos set paused=true where id='7'")
  await free(first.lease.id)
  await promoteDue(db)
  assert.equal((await instructions(db, agents[1]))[0].action, 'WAIT')
  await db.all("update repos set paused=false where id='7'")
  await Promise.all([promoteDue(db), promoteDue(db)])
  const active = (await instructions(db, agents[1]))[0]
  assert.equal(active.action, 'WORK')
  assert.equal(active.id, blue.waiting.id)
  assert.ok(active.branch)
  assert.equal((await request(1, ['SRC/a', 'tests/a'])).lease.id, active.id)
  assert.equal((await instructions(db, agents[2]))[0].action, 'WAIT')
  await assert.rejects(cancel(active.id, 1), /no longer waiting/)
  await db.all("update leases set expires=now()-interval '1 minute' where id=$1", [active.id])
  await promoteDue(db)
  assert.equal((await instructions(db, agents[2]))[0].action, 'WORK')
  const join = () =>
    db.tx((tx) => reserve(tx, repo, { issue: 23, paths: ['tests/'], wait: true }, agents[0]))
  const ticket = await join()
  await cancel(ticket.waiting.id, 0)
  assert.deepEqual(await instructions(db, agents[0]), [])
  await join()
  await db.all("update waitlist set expires=now()-interval '1 minute'")
  await promoteDue(db)
  assert.equal(await db.one('select id from waitlist'), undefined)
  await join()
  await db.tx((tx) => revoke(tx, repo, agents[0]))
  await free(gold.waiting.id)
  assert.equal(await db.one('select id from waitlist'), undefined)
  assert.deepEqual(await instructions(db, agents[0]), [])
})
