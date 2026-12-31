import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { application } from '../server/app.js'
import { connect } from './database.js'
import { addAgent, reserve, snapshot, release } from '../server/leases.js'
import { sendSummary } from '../bin/watch.js'

test('watcher sends only revision outcomes and cannot certify a PR or report on another workspace', async (t) => {
  const db = await connect()
  const server = application(db, true).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await db.close()
  })
  await db.all("insert into repos(id,name) values('1','x'),('2','y')")
  const runner = await addAgent(db, '1', { name: 'Trusted runner' })
  const outsider = await addAgent(db, '2', { name: 'Other' })
  const leases = []
  for (const n of [1, 2]) {
    const agent = await addAgent(db, '1', { name: 'worker' + n })
    leases.push(
      (await db.tx((tx) => reserve(tx, '1', { issue: n, paths: [n + '.js'] }, agent.id))).lease,
    )
  }
  const report = {
    cases: ['main', ...leases.map((l) => l.branch)].map((ref, i) => ({
      ref,
      sha: String(i).repeat(40),
      test: 'pass',
      notes: ['private text'],
    })),
    pairs: [{ outcome: 'failed together twice', paths: ['private text'] }],
  }
  const env = { RELAY_URL: 'http://127.0.0.1:' + server.address().port, RELAY_TOKEN: runner.key }
  await assert.rejects(sendSummary(report, { ...env, RELAY_TOKEN: outsider.key }), /409/)
  await assert.rejects(sendSummary(report, { ...env, RELAY_TOKEN: 'bad' }), /401/)
  await assert.rejects(sendSummary({ ...report, pairs: [] }, env), /400/)
  await sendSummary(report, env)
  await sendSummary(report, env)
  const state = await snapshot(db, '1')
  assert.equal(state.pulls.length, 0)
  assert.equal(state.events.filter((e) => e.kind === 'comparison').length, 1)
  assert.equal(state.watchReports[0].failed, true)
  assert.match(state.watchReports[0].message, /#1 \+ #2 failed together twice/)
  assert.ok(!JSON.stringify(state.watchReports).includes('private text'))
  report.pairs[0].outcome = 'pass'
  await sendSummary(report, env)
  const fresh = await snapshot(db, '1')
  assert.equal(fresh.watchReports.length, 1)
  assert.equal(fresh.watchReports[0].failed, false)
  await db.tx((tx) => release(tx, '1', leases[0].id))
  await assert.rejects(sendSummary(report, env), /409/)
})
