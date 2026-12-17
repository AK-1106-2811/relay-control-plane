import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { connect, enqueue } from '../server/db.js'
import {
  reserve,
  addAgent,
  normalize,
  overlaps,
  covered,
  release,
  revoke,
  snapshot,
} from '../server/leases.js'
import { signature, register, ingest } from '../server/github.js'
import { evaluate, preflight, complete } from '../server/verify.js'
import { claim, settle, runOne, maintain } from '../server/worker.js'
import { application } from '../server/app.js'
let db, alice, bob, server, url
const repo = { id: '42', installation: '9', name: 'demo/test', branch: 'main' }
const reserveFor = (agent, issue, paths, opts = {}) =>
  db.tx((t) => reserve(t, '42', { issue, paths, ...opts }, agent.id))
before(async () => {
  if (
    process.env.RELAY_TEST_DB &&
    !/^postgresql:\/\/[^/]+@(localhost|127\.0\.0\.1)(:\d+)?\/relay_ci$/.test(process.env.RELAY_TEST_DB)
  )
    throw new Error('Use a fresh local relay_ci database')
  db = await connect(process.env.RELAY_TEST_DB)
  await register(db, repo)
  alice = await addAgent(db, '42', { name: 'A' })
  bob = await addAgent(db, '42', { name: 'B' })
  server = application(db, false).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  url = 'http://127.0.0.1:' + server.address().port
})
after(async () => {
  server?.close()
  await db?.close()
})
test('path boundaries, renames and traversal', () => {
  for (const p of ['..', '/absolute', './test', 'a/../b', 'src//a', 'src/*', 'C:\\bad', 'x/.git/config'])
    assert.throws(() => normalize(p))
  assert.equal(overlaps('src/', 'SRC/a'), true)
  assert.equal(overlaps('src', 'src2/a'), false)
  assert.equal(covered(['src/'], 'Src/a'), false)
  assert.equal(covered(['src/'], 'src/sub/a'), true)
})
test('32 simultaneous reservations have exactly one winner and recover after TTL', async () => {
  const rows = await Promise.all(
    Array.from({ length: 32 }, (_, i) => reserveFor(i % 2 ? alice : bob, 100 + i, ['assets/'])),
  )
  assert.equal(rows.filter((r) => r.lease).length, 1)
  const winner = rows.find((r) => r.lease).lease
  assert.ok((await reserveFor(alice, winner.issue, ['elsewhere'])).conflict)
  await db.all("update leases set expires=now()-interval '1 second' where id=$1", [winner.id])
  assert.ok((await reserveFor(alice, winner.issue, ['assets/a'])).lease)
  assert.ok((await db.tx((t) => reserve(t, '42', {}, winner.agent, winner.id))).conflict)
})
test('agent authentication, idempotency, ownership, conflict, renewal and release through HTTP', async () => {
  const post = (path, data, key = alice.key) =>
    fetch(url + '/v1/leases' + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  const input = { issue: 330, paths: ['retry.ts'], requestKey: 'stable' }
  assert.equal((await post('', input, 'bad')).status, 401)
  const r = await (await post('', input)).json()
  assert.equal((await (await post('', input)).json()).lease.id, r.lease.id)
  assert.equal((await post('', input, bob.key)).status, 409)
  assert.equal((await post('/' + r.lease.id + '/release', {}, bob.key)).status, 404)
  assert.equal((await post('/' + r.lease.id + '/renew', { ttl: 120 })).status, 200)
  assert.equal((await post('/' + r.lease.id + '/release', {})).status, 200)
  assert.equal((await post('', input)).status, 409)
  assert.equal((await fetch(url + '/api/repos/42')).status, 401)
})
test('cross-tenant isolation and pause', async () => {
  await register(db, { ...repo, id: '43', name: 'other/test' })
  await assert.rejects(
    db.tx((t) => reserve(t, '43', { agent: alice.id, issue: 10, paths: ['a'] })),
    { status: 403 },
  )
  await db.all("update repos set paused=true where id='43'")
  await assert.rejects(
    db.tx((t) => reserve(t, '43', {})),
    { status: 423 },
  )
})
test('signature, deduplication, coalescing, recovery and stale owner fencing', async () => {
  const raw = Buffer.from('{"a":1}')
  const sig = 'sha256=' + createHmac('sha256', 'secret').update(raw).digest('hex')
  assert.ok(signature(raw, sig, 'secret'))
  assert.ok(!signature(Buffer.from('x'), sig, 'secret'))
  assert.ok(!signature(raw, 'short', 'secret'))
  const hook = (id) =>
    db.tx((t) =>
      ingest(t, 'pull_request', id, {
        action: 'opened',
        repository: { id: 42, full_name: repo.name, default_branch: 'main' },
        installation: { id: 9 },
      }),
    )
  assert.equal(await hook('a'), 'accepted')
  assert.equal(await hook('a'), 'duplicate')
  await due()
  const first = await claim(db)
  assert.equal(await claim(db), undefined)
  await hook('b')
  await settle(db, first)
  await due()
  const second = await claim(db)
  assert.ok(second.revision > first.revision)
  await db.all("update jobs set until_time=now()-interval '1 minute'")
  const replacement = await claim(db)
  await settle(db, second)
  assert.equal((await db.one('select owner from jobs')).owner, replacement.owner)
  await settle(db, replacement)
})
async function due() {
  await db.all("update jobs set due=now()-interval '1 second'")
}
const patch = (filename) => ({
  filename,
  status: 'added',
  patch: '@@ -0,0 +1 @@\n+rotateToken()',
  additions: 1,
  deletions: 0,
})
const makePR = (num, lease) => ({
  number: num,
  state: 'open',
  draft: false,
  title: 'Rotate session ' + num,
  body: 'Fixes #' + lease.issue,
  head: { sha: String(num).repeat(40), ref: lease.branch, repo: { id: 42 } },
  base: { sha: '0'.repeat(40), repo: { id: 42 } },
  changed_files: 1,
})
test('semantic result validation fails closed and rename scope is enforced', () => {
  const peers = [{ number: 2 }]
  assert.throws(() => evaluate({ spec: 'pass', reason: 'ok', peers: [] }, peers))
  assert.equal(
    evaluate(
      {
        spec: 'pass',
        reason: 'ok',
        peers: [{ number: 2, relation: 'contradiction', evidence: 'different policy' }],
      },
      peers,
    ).status,
    'Overlap',
  )
  assert.equal(evaluate({ spec: 'uncertain', reason: 'missing', peers: [] }, []).status, 'Spec drift')
  const target = {
    lease: { paths: ['src/'], issue: 99 },
    issue: { state: 'open', number: 99 },
    pr: makePR(1, { issue: 99 }),
    authorized: true,
    complete: true,
    files: [{ filename: 'src/a', previous_filename: 'admin/token' }],
  }
  assert.match(preflight(target, [target]), /admin\/token/)
  assert.equal(complete([{ ...patch('a'), additions: 2 }], 1), false)
})
test('full worker checks both PRs, reopens opportunities on close, verifies queue, and rejects unleased commit', async () => {
  const a = (await reserveFor(alice, 1, ['src/token'])).lease
  const b = (await reserveFor(bob, 2, ['lib/refresh'])).lease
  let prs = [makePR(1, a), makePR(2, b)]
  const checks = []
  let calls = 0
  const client = async () => async (path, method, data) => {
    if (path.startsWith('/pulls?')) return prs
    if (path.startsWith('/issues/'))
      return { number: Number(path.split('/')[2]), state: 'open', title: 'Rotation' }
    if (path.startsWith('/pulls/')) {
      const n = Number(path.split('/')[2])
      return path.includes('/files')
        ? [patch(n === 1 ? 'src/token' : 'lib/refresh')]
        : prs.find((p) => p.number === n)
    }
    if (path.startsWith('/compare/')) return { files: [patch('src/token')] }
    if (path === '/check-runs') {
      checks.push(data)
      return { id: checks.length }
    }
    if (method === 'PATCH') {
      Object.assign(checks[Number(path.split('/')[2]) - 1], data)
      return
    }
    throw Error(path)
  }
  const model = async (input) => {
    calls++
    return {
      spec: 'pass',
      reason: 'Matches issue',
      peers: input.peers.map((p) => ({
        number: p.number,
        relation: 'duplicate',
        evidence: 'Both rotate token',
      })),
    }
  }
  const run = async (target, payload) => {
    await enqueue(db, '42', target, payload)
    await due()
    await runOne(db, client, model)
    assert.equal((await db.all('select * from jobs')).length, 0)
  }
  await run()
  assert.deepEqual(
    checks.map((c) => c.conclusion),
    ['failure', 'failure'],
  )
  assert.equal(calls, 2)
  await run()
  assert.equal(calls, 2)
  await db.tx((t) => release(t, '42', a.id))
  prs = prs.slice(0, 1)
  await run()
  assert.equal(checks.at(-1).conclusion, 'success')
  assert.equal((await snapshot(db, '42')).pulls.length, 1)
  await run('group', { base_sha: prs[0].base.sha, head_sha: 'group' })
  assert.equal(checks.at(-1).conclusion, 'success')
  assert.equal(checks.at(-1).head_sha, 'group')
  // New event during a model call must suppress a stale green result.
  prs[0].title = 'New specification'
  await enqueue(db, '42')
  await due()
  await runOne(db, client, async (input) => {
    await db.tx((t) => enqueue(t, '42'))
    return model(input)
  })
  assert.equal(checks.at(-1).status, 'in_progress')
  assert.equal((await db.all('select * from jobs')).length, 1)
  await due()
  await runOne(db, client, model)
  assert.equal(checks.at(-1).conclusion, 'success')
  prs[0].title = 'Model is offline'
  await enqueue(db, '42')
  await due()
  await runOne(db, client, async () => {
    throw new Error('Verifier HTTP 503')
  })
  assert.equal(checks.at(-1).conclusion, 'failure')
  assert.equal((await db.one('select attempts from jobs')).attempts, 1)
  await due()
  await runOne(db, client, model)
  assert.equal(checks.at(-1).conclusion, 'success')
  prs[0].head.sha = 'c'.repeat(40)
  await run()
  assert.equal(checks.at(-1).conclusion, 'failure')
  assert.match(checks.at(-1).output.summary, /lease/)
  await maintain(db)
})
test('uninstall disables credentials and removes jobs', async () => {
  await db.tx((t) => ingest(t, 'installation', 'gone', { action: 'deleted', installation: { id: 9 } }))
  assert.ok((await db.one('select revoked from agents where id=$1', [alice.id])).revoked)
  assert.equal((await db.all('select * from jobs')).length, 0)
})
