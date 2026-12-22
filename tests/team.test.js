import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { connect, hash, enqueue } from './database.js'
import { application } from '../server/app.js'
import { addAgent, reserve } from '../server/leases.js'
import { runOne } from '../server/worker.js'
import { provider } from '../server/core.js'

async function setup(t, verifier = 'core') {
  Object.assign(process.env, {
    ORIGIN: 'https://team.example.org',
    MODEL_NAME: 'test',
    MODEL_URL: 'https://example.org/chat',
    MODEL_KEY: 'test',
  })
  const db = await connect()
  const server = application(db, false, undefined, null).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await db.close()
  })
  const repo = { id: '5', name: 'team/shop', installation: '7', branch: 'main' }
  const base = 'http://127.0.0.1:' + server.address().port
  const user = async (login, userId, role = 'admin') => {
    await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
      hash(login),
      JSON.stringify({ repos: [{ ...repo, role }], login, userId }),
    ])
    return async (path = '', body, status = 200) => {
      const r = await fetch(base + '/api/repos/5' + path, {
        headers: {
          cookie: 'sid=' + login,
          origin: process.env.ORIGIN,
          'content-type': 'application/json',
        },
        method: body ? 'POST' : 'GET',
        body: JSON.stringify(body),
      })
      const response = await r.json()
      assert.equal(r.status, status, JSON.stringify(response))
      return response
    }
  }
  const author = await user('sam', '1'),
    kim = await user('kim', '2', 'reviewer'),
    pat = await user('pat', '3', 'reviewer'),
    admin = await user('dev', '4')
  await author('/connect', { verifier, providerId: provider().id })
  assert.equal((await author()).repo.independent_review, false)
  await author('/team', { enabled: true, independent: true })
  const agent = await addAgent(db, '5', { name: 'Blue' })
  const gold = await addAgent(db, '5', { name: 'Gold' })
  const status = async (key = agent.key) =>
    (await fetch(base + '/v1/status', { headers: { authorization: 'Bearer ' + key } })).json()
  const { lease } = await db.tx((tx) => reserve(tx, '5', { issue: 1, paths: ['cart.js'] }, agent.id))
  const pr = {
    user: { id: 1 },
    number: 2,
    body: 'Fixes #1',
    title: 'Cart',
    state: 'open',
    changed_files: 1,
    head: { ref: lease.branch, sha: 'a'.repeat(40), repo: { id: 5 } },
    base: { ref: 'main', sha: 'base', repo: { id: 5 } },
  }
  const issue = { state: 'open', title: 'Round totals', number: 1, body: 'After discount' }
  const file = {
    filename: 'cart.js',
    status: 'added',
    additions: 1,
    deletions: 0,
    patch: '@@ -0,0 +1 @@\n+round(total)',
  }
  const checks = []
  const client = async () => async (path, method, data) => {
    if (path.startsWith('/pulls?')) return [pr]
    if (path === '/pulls/2') return pr
    if (path.startsWith('/pulls/2/files?')) return [file]
    if (path === '/issues/1') return issue
    if (path.startsWith('/compare/')) return { files: [file] }
    if (path === '/check-runs') return { id: checks.push(data) }
    if (method === 'PATCH') return Object.assign(checks.at(-1), data)
    throw Error(path)
  }
  const calls = []
  const run = async (group = false, pass = true) => {
    await enqueue(
      db,
      '5',
      group ? 'queue' : 'sync',
      group ? { base_sha: 'base', head_sha: 'group', base_ref: 'refs/heads/main' } : {},
    )
    await db.all('update jobs set due=now()')
    await runOne(db, client, async (input) => {
      calls.push(input)
      return { spec: pass ? 'pass' : 'fail', reason: pass ? 'OK' : 'Incorrect calculation', peers: [] }
    })
    assert.deepEqual(await db.all('select target,error from jobs'), [])
    return (await author()).pulls[0]
  }
  return { db, author, admin, kim, pat, status, gold, pr, issue, checks, run, calls }
}
const confirm = '/reviews/2/confirm',
  request = '/reviews/2/request-changes',
  withdraw = '/reviews/2/withdraw'
const correction = 'Cover the empty cart case and check rounding.'
const review = (p) => ({ note: 'Checked both totals and tests', digest: p.detail.digest })

test('independent local review returns private feedback to the right agent, then requires fresh approval', async (t) => {
  const { db, author, admin, kim, pat, status, gold, pr, issue, checks, run } = await setup(t)
  const first = await run()
  assert.equal(first.status, 'Needs review')
  assert.equal((await kim()).repo.independent_review, true)
  await author(confirm, review(first), 403)
  await author(request, review(first), 403)
  await kim(request, { ...review(first), note: 'fix' }, 400)
  await kim(request, { ...review(first), note: correction })
  await pat(confirm, review(first), 409)
  assert.equal((await status())[0].action, 'WAIT')
  const blocked = await run()
  assert.equal(blocked.status, 'Changes requested')
  assert.equal(checks.at(-1).conclusion, 'failure')
  assert.ok(!JSON.stringify(checks).includes(correction))
  const [instruction] = await status()
  assert.equal(instruction.action, 'REVIEW_FEEDBACK')
  assert.deepEqual(instruction.feedback, { commit: pr.head.sha, reviewer: 'kim', note: correction })
  assert.deepEqual(await status(gold.key), [])
  const withdrawal = { requestId: blocked.detail.request.id }
  await author(withdraw, withdrawal, 403)
  await pat(withdraw, withdrawal, 403)
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'failure')
  issue.body = 'Includes shipping'
  assert.equal((await run()).status, 'Changes requested')
  pr.head.sha = 'b'.repeat(40)
  const updated = await run()
  assert.equal(updated.status, 'Needs review')
  assert.equal(updated.detail.request, undefined)
  assert.equal((await status())[0].feedback, null)
  assert.equal(await db.one('select * from change_requests'), undefined)
  await kim(confirm, review(first), 409)
  await kim(withdraw, withdrawal, 409)
  await admin(confirm, review(updated))
  assert.equal((await run()).status, 'Verified')
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'success')
  await author('/team', { enabled: false })
  await kim('', undefined, 403)
  assert.equal((await author()).repo.independent_review, true)
  const fresh = await run()
  assert.equal(fresh.status, 'Needs review')
  await author(confirm, review(fresh), 403)
  await author('/team', { enabled: false, independent: false })
  const restored = await run()
  await author(confirm, review(restored))
  assert.equal((await run()).status, 'Verified')
})

test('AI passes still need an independent person and failed AI checks cannot be manually approved', async (t) => {
  const { author, kim, admin, checks, pr, calls, run } = await setup(t, 'model')
  const pending = await run()
  assert.equal(pending.status, 'Needs review')
  assert.equal(pending.detail.spec, 'pass')
  assert.equal(pending.detail.modelReason, 'OK')
  assert.equal(checks.at(-1).conclusion, 'failure')
  await author(confirm, review(pending), 403)
  await kim(request, { ...review(pending), note: correction })
  const blocked = await run()
  assert.equal(blocked.status, 'Changes requested')
  const withdrawal = { requestId: blocked.detail.request.id }
  await admin(withdraw, withdrawal)
  await kim(withdraw, withdrawal, 409)
  const again = await run()
  assert.equal(again.status, 'Needs review')
  assert.notEqual(again.detail.digest, pending.detail.digest)
  await kim(confirm, review(pending), 409)
  await kim(confirm, review(again))
  const verified = await run()
  assert.equal(verified.status, 'Verified')
  assert.equal(verified.detail.decision.actor, 'kim')
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'success')
  assert.equal(calls.length, 1)
  pr.head.sha = 'c'.repeat(40)
  const failed = await run(false, false)
  assert.equal(failed.status, 'Spec drift')
  await kim(confirm, review(failed), 409)
  assert.ok(!JSON.stringify(calls).includes(correction))
  delete pr.user
  const unknown = await run()
  assert.equal(unknown.status, 'Needs review')
  assert.ok(!unknown.detail.signable)
  await admin(confirm, review(unknown), 409)
})

test('a request survives a policy change and an old form cannot clear a newer request', async (t) => {
  const { author, admin, kim, pat, run, checks, db } = await setup(t)
  const original = await run()
  await kim(request, { ...review(original), note: correction })
  const blocked = await run()
  const first = { requestId: blocked.detail.request.id }
  await author('/team', { enabled: false, independent: false })
  await kim(withdraw, first, 403)
  await author(withdraw, first, 403)
  assert.equal((await run()).status, 'Changes requested')
  await admin(withdraw, first)
  await author('/team', { enabled: true, independent: true })
  const fresh = await run()
  assert.equal(fresh.status, 'Needs review')
  await kim(confirm, review(original), 409)
  await pat(request, { ...review(fresh), note: 'Verify the second discount separately.' })
  const latest = await run()
  assert.notEqual(latest.detail.request.id, first.requestId)
  await admin(withdraw, first, 409)
  await kim(withdraw, { requestId: latest.detail.request.id }, 403)
  assert.equal(checks.at(-1).conclusion, 'failure')
  assert.equal((await db.one('select actor from change_requests')).actor, 'pat')
})
