import test from 'node:test'
import assert from 'node:assert/strict'
import { connect } from './database.js'
import { reserve, snapshot, release } from '../server/leases.js'
import { seed } from '../server/demo.js'
import { decide, resume, recordReview, instructions, removeRule } from '../server/conflicts.js'

test('decision is revision-bound, reversible and prevents future collisions across distinct paths', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const { pulls, leases } = await snapshot(db, 'demo')
  const a = pulls.find((p) => p.num === 247),
    b = pulls.find((p) => p.num === 244)
  const data = {
    keep: a.num,
    pause: b.num,
    keepSha: a.sha,
    pauseSha: b.sha,
    pair: [a.detail.files[0], b.detail.files[0]],
  }
  const run = (d) => db.tx((c) => decide(c, 'demo', d, 'owner'))
  await assert.rejects(run({ ...data, pauseSha: 'outdated' }), { status: 409 })
  await assert.rejects(run({ ...data, pair: ['made-up.ts', data.pair[1]] }), { status: 400 })
  await run(data)
  const lease = leases.find((l) => l.branch === b.branch)
  const status = async () => (await instructions(db, lease.agent)).find((x) => x.id === lease.id)
  assert.equal((await status()).action, 'STOP')
  await assert.rejects(
    db.tx((c) => reserve(c, 'demo', {}, lease.agent, lease.id)),
    { status: 423 },
  )
  const { pauseId } = await status()
  await db.tx((c) => resume(c, 'demo', b.num, 'owner', pauseId))
  assert.equal((await status()).action, 'COORDINATE')
  await db.tx((c) => release(c, 'demo', lease.id))
  const reserveAgain = () =>
    db.tx((c) => reserve(c, 'demo', { agent: lease.agent, issue: 991, paths: ['src/session/'] }))
  assert.match((await reserveAgain()).error, /linked/)
  const rule = (await snapshot(db, 'demo')).rules[0]
  await db.tx((c) => removeRule(c, 'demo', rule.id, 'owner'))
  assert.ok((await reserveAgain()).lease)
})
test('retry brake counts distinct revisions and ignores repeated callbacks', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const l = (await snapshot(db, 'demo')).leases[0]
  const fail = (sha) =>
    recordReview(db, 'demo', { head: { ref: l.branch, sha }, number: 301 }, l, 'Spec drift')
  for (const sha of ['d1', 'd2', 'd3'])
    await recordReview(
      db,
      'demo',
      { head: { ref: l.branch, sha }, number: 301, draft: true },
      l,
      'Blocked',
    )
  await fail('early')
  await recordReview(
    db,
    'demo',
    { head: { ref: l.branch, sha: 'pending' }, number: 301 },
    l,
    'Needs review',
  )
  for (const sha of ['one', 'one', 'one', 'two']) await fail(sha)
  assert.equal((await snapshot(db, 'demo')).holds.length, 0)
  await fail('three')
  assert.equal((await snapshot(db, 'demo')).holds.length, 1)
})

test('ruleset inspection checks the app source, not only the displayed name', async () => {
  const { inspect, template } = await import('../server/protection.js')
  const example = template('3421')
  assert.equal(example.enforcement, 'disabled')
  assert.deepEqual(inspect(example.rules, '3421'), {
    check: true,
    strict: true,
    pull: true,
    queue: false,
  })
  assert.equal(inspect(example.rules, '2222').check, false)
  assert.equal(inspect(example.rules, '2222').strict, false)
})

test('unavailable GitHub rules never imply the Relay check is enforced', async () => {
  const { inspectBranch } = await import('../server/protection.js')
  const denied = Object.assign(Error('Rules unavailable'), { http: 403 })
  for (const flag of [false, true]) {
    const lookup = async (path) => {
      if (path.startsWith('/rules/')) throw denied
      assert.equal(path, '/branches/team%2Fmain')
      return { name: 'team/main', protected: flag }
    }
    assert.deepEqual(await inspectBranch(lookup, 'team/main', '123'), {
      protected: flag,
      rulesAvailable: false,
    })
  }
  await assert.rejects(
    inspectBranch(
      async () => {
        throw denied
      },
      'main',
      '123',
    ),
  )
  const incomplete = await inspectBranch(async () => Array(100).fill({ type: 'other' }), 'main', '123')
  assert.equal(incomplete.complete, false)
})
