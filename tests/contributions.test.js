import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connect, enqueue } from './database.js'
import { addAgent, reserve, release } from '../server/leases.js'
import { instructions } from '../server/conflicts.js'
import { register } from '../server/github.js'
import { runOne } from '../server/worker.js'
import { attest, provider, setVerifier } from '../server/core.js'

const file = (filename, edit) => ({
  filename,
  patch: '@@ -0,0 +1 @@\n+' + edit,
  status: 'added',
  additions: 1,
  deletions: 0,
})
test('mixed repositories isolate forks, retain agent controls and require independent review even with AI', async (t) => {
  Object.assign(process.env, {
    MODEL_NAME: 'test',
    MODEL_KEY: 'test',
    MODEL_URL: 'https://example.org/test',
  })
  const db = await connect()
  t.after(() => db.close())
  const id = '42'
  await register(db, { id, installation: '66', name: 'team/shop', branch: 'main' })
  const setPolicy = (mixed) =>
    db.tx((tx) => setVerifier(tx, id, { verifier: 'model', providerId: provider().id, mixed }, 'sam'))
  await setPolicy(false)
  const a = await addAgent(db, id, { name: 'Worker' })
  const { lease } = await db.tx((tx) => reserve(tx, id, { issue: 88, paths: ['cart.js'] }, a.id))
  const pr = (number, ref, source) => ({
    number,
    state: 'open',
    draft: false,
    changed_files: 1,
    user: { id: number, login: 'writer' + number },
    title: number === 1 ? 'Total cost' : 'Private contribution ' + number,
    body: number === 1 ? 'Fixes #88' : 'Private description',
    head: { repo: { id: source }, sha: String(number).repeat(40), ref },
    base: { repo: { id: 42 }, ref: 'main', sha: 'base' },
  })
  const prs = [pr(1, lease.branch, 42), pr(2, 'regular', 42), pr(3, 'fix', 7), pr(4, lease.branch, 8)]
  const files = [
    file('cart.js', 'calc()'),
    file('notes.md', 'Private contribution'),
    file('tax.js', 'Private fork'),
    file('misc.js', 'Private shadow'),
  ]
  const checks = [],
    requests = []
  let denied
  const client = async () => async (path, method, data) => {
    if (path.startsWith('/pulls?')) return prs
    const i = Number(path.split('/')[2]) - 1
    if (path === '/issues/88') return { number: 88, title: 'Totals', state: 'open' }
    if (path.startsWith('/pulls/')) return path.includes('/files?') ? [files[i]] : prs[i]
    if (path.startsWith('/compare/')) return { files: [files[2]] }
    if (path === '/check-runs') {
      if (denied === 'create' && data.head_sha === prs[2].head.sha)
        throw Object.assign(Error('GitHub HTTP 422'), { http: 422 })
      return { id: checks.push(data) }
    }
    if (denied === 'update' && checks[i]?.head_sha === prs[2].head.sha)
      throw Object.assign(Error('GitHub HTTP 403'), { http: 403 })
    if (method === 'PATCH') return Object.assign(checks[i], data)
    throw Error(path)
  }
  const model = async (input) => {
    requests.push(input)
    return {
      spec: 'pass',
      reason: 'OK',
      peers: input.peers.map((p) => ({ number: p.number, relation: 'independent', evidence: 'OK' })),
    }
  }
  const run = async (group = false) => {
    await enqueue(db, id, group ? 'queue' : 'sync', group ? { base_sha: 'base', head_sha: 'group' } : {})
    await db.all('update jobs set due=now()')
    await runOne(db, client, model)
    assert.equal(await db.one('select error from jobs'), undefined)
    return db.all('select * from pulls order by num')
  }
  const sign = (p, userId, override = false) =>
    db.tx((tx) =>
      attest(
        tx,
        id,
        p.num,
        { digest: p.detail.digest, note: 'Read the patch and checked the tests', override },
        'user' + userId,
        { userId },
      ),
    )
  const strict = await run()
  assert.deepEqual(
    strict.map((p) => p.status),
    ['Verified', 'Blocked', 'Blocked', 'Blocked'],
  )
  assert.equal(strict[3].issue, null)
  assert.equal(strict[3].detail.proof, null)
  assert.equal((await instructions(db, a.id)).length, 1)
  assert.equal(strict[3].branch, '8:' + lease.branch)
  await setPolicy(true)
  for (const op of ['create', 'update']) {
    denied = op
    const partial = await run()
    assert.equal(partial[2].status, 'Error')
    assert.equal(partial[2].detail.signable, false)
    assert.equal(partial[0].status, 'Verified')
    assert.equal(partial[1].status, 'Needs review')
  }
  denied = undefined
  const mixed = await run()
  // Two different people can confirm separate changes in the same pending
  // refresh. No self-approval or second decision on a single change.
  await sign(mixed[1], '9')
  await assert.rejects(sign(mixed[1], '10'), { status: 409 })
  await assert.rejects(sign(mixed[2], '3'), { status: 403 })
  await sign(mixed[2], '10')
  const approved = await run()
  assert.equal(approved[1].status, 'Verified')
  assert.equal(approved[2].status, 'Verified')
  await setPolicy(true)
  await run()
  await sign(mixed[1], '9')
  await enqueue(db, id, 'sync', { force: true })
  await assert.rejects(sign(mixed[2], '10'), { status: 409 })
  await setPolicy(true)
  await run()
  assert.deepEqual(
    mixed.map((p) => p.status),
    ['Verified', 'Needs review', 'Needs review', 'Blocked'],
  )
  assert.equal(mixed[2].detail.fork, true)
  assert.equal(mixed[2].detail.engine, 'contribution')
  assert.equal(mixed[1].detail.signable, true)
  await assert.rejects(sign(mixed[2], '3'), { status: 403 })
  await assert.rejects(sign(mixed[2], undefined), { status: 403 })
  await sign(mixed[2], '9')
  const reviewed = await run()
  assert.equal(reviewed[2].status, 'Verified')
  assert.equal(reviewed[2].detail.decision.actor, 'user9')
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'success')
  // Pre-upgrade reports only carried a display name. A missing identity must
  // neither keep a green check nor prevent a new reviewer from confirming it.
  await db.all("update pulls set detail=detail-'independent' where repo=$1 and num=3", [id])
  await db.all('update attestations set actor_id=null where repo=$1 and num=3', [id])
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'failure')
  const migrated = (await run())[2]
  assert.equal(migrated.status, 'Needs review')
  await assert.rejects(sign(migrated, '3'), { status: 403 })
  await sign(migrated, '10')
  assert.equal((await run())[2].detail.decision.actor, 'user10')
  assert.equal(
    (await db.one('select actor_id from attestations where repo=$1 and num=3', [id])).actor_id,
    '10',
  )
  prs[2].body = 'Updated description'
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'failure')
  assert.equal((await run())[2].status, 'Needs review')
  await assert.rejects(sign(mixed[2], '9'), { status: 409 })
  prs[2].draft = true
  assert.equal((await run())[2].status, 'Blocked')
  prs[2].draft = false
  files[2] = file('tax.js', 'calc()')
  prs[2].head.sha = 'conflicting'
  const dup = await run()
  assert.equal(dup[0].status, 'Overlap')
  assert.equal(dup[2].status, 'Overlap')
  await assert.rejects(sign(dup[2], '9'), { status: 409 })
  await assert.rejects(sign(dup[0], '9', true), { status: 409 })
  await assert.rejects(sign(dup[2], '3', true), { status: 403 })
  await sign(dup[2], '9', true)
  const overridden = await run()
  assert.equal(overridden[2].status, 'Verified')
  assert.equal(overridden[0].status, 'Overlap')
  files[2] = file('tax.js', 'Private change')
  prs[2].head.sha = 'new'
  delete files[2].patch
  const incomplete = await run()
  assert.equal(incomplete[0].status, 'Needs review')
  assert.equal(incomplete[2].detail.signable, undefined)
  await db.tx((tx) => setVerifier(tx, id, { verifier: 'core', readyOnly: true }, 'sam'))
  prs[2].draft = true
  const delayed = await run()
  assert.equal(delayed[2].status, 'Blocked')
  await sign(delayed[0], '10')
  assert.equal((await run())[0].status, 'Verified')
  prs[2].head.sha = 'unfinished'
  assert.equal((await run())[0].status, 'Verified')
  prs[2].draft = false
  const reopened = await run()
  assert.equal(reopened[0].status, 'Needs review')
  assert.equal(reopened[0].detail.signable, false)
  await assert.rejects(sign(delayed[0], '10'), { status: 409 })
  await db.tx((tx) =>
    setVerifier(tx, id, { verifier: 'model', providerId: provider().id, readyOnly: false }, 'sam'),
  )
  files[2] = file('tax.js', 'Private change')
  await db.tx((tx) => release(tx, id, lease.id))
  prs[0].head.sha = 'expired'
  let [expired] = await run()
  assert.equal(expired.status, 'Blocked')
  prs[0].head.ref = 'renamed'
  ;[expired] = await run()
  assert.equal(expired.status, 'Blocked')
  assert.equal(expired.detail.contribution, false)
  assert.ok(requests.length > 0)
  assert.ok(requests.every((i) => i.target.number === 1 && i.peers.length === 0))
  assert.doesNotMatch(JSON.stringify(requests), /Private/)
  await setPolicy(false)
  assert.equal((await run())[2].status, 'Blocked')
})
