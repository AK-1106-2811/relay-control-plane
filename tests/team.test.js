import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { connect, hash, enqueue } from './database.js'
import { application } from '../server/app.js'
import { addAgent, reserve, promoteDue } from '../server/leases.js'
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
    await db.all("insert into sessions values($1,$2,now()+interval '15 minutes',clock_timestamp())", [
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
      assert.equal(r.status, status, response.error)
      return response
    }
  }
  const author = await user('sam', '1'),
    admin = await user('dev', '4')
  await author('/connect', { verifier, providerId: provider().id })
  assert.equal((await author()).repo.independent_review, false)
  await author('/team', { enabled: true, independent: true })
  const kim = await user('kim', '2', 'reviewer')
  const pat = await user('pat', '3', 'reviewer')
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
  return { db, base, author, admin, kim, pat, status, gold, agent, pr, issue, checks, run, calls }
}

test('two administrators replacing one key receive only one usable replacement', async (t) => {
  const { base, gold, status } = await setup(t)
  const results = await Promise.all(
    ['sam', 'dev'].map((login) =>
      fetch(base + '/api/repos/5/agents/' + gold.id + '/rotate', {
        method: 'POST',
        headers: {
          cookie: 'sid=' + login,
          origin: process.env.ORIGIN,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ version: 1, lifetimeHours: 24 }),
      }),
    ),
  )
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  const next = await results.find((r) => r.ok).json()
  assert.deepEqual(await status(next.key), [])
  assert.equal(next.key_version, 2)
  const stale = await results.find((r) => !r.ok).json()
  assert.ok(!('key' in stale))
})

test('only admins replace keys, stale changes fail and the original branch survives', async (t) => {
  const { db, base, author, admin, kim, gold, status } = await setup(t)
  const agent = async (key, path, body, code = 200) => {
    const res = await fetch(base + '/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(res.status, code)
    return res.json()
  }
  const path = '/agents/' + gold.id + '/rotate'
  const body = { version: 1, lifetimeHours: 1 }
  assert.equal(gold.key_expires, null)
  const { lease } = await agent(gold.key, 'leases', { issue: 3, paths: ['test.js'], ttl: 300 })
  await agent(gold.key, 'leases', { issue: 1, paths: ['cart.js'], ttl: 300, wait: true }, 202)
  await kim(path, body, 403)
  await author(path, { version: 1 }, 400)
  await author(path, { ...body, lifetimeHours: 0 }, 400)
  await db.all("insert into repos(id,name) values('6','other/shop')")
  const other = await addAgent(db, '6', { name: 'Gold' })
  await admin('/agents/' + other.id + '/rotate', body, 409)
  assert.deepEqual(await status(other.key), [])
  const next = await admin(path, body)
  assert.equal(next.key_version, 2)
  assert.equal(next.id, gold.id)
  await author(path, body, 409)
  await agent(gold.key, 'status', undefined, 401)
  await agent(gold.key, 'leases', undefined, 401)
  await agent(gold.key, 'leases/' + lease.id + '/release', {}, 401)
  const view = await author()
  assert.equal(view.agents.find((a) => a.id === gold.id).last_contact, null)
  assert.equal(view.waiting[0].expires, next.key_expires)
  assert.equal(view.leases.find((l) => l.id === lease.id).expires, next.key_expires)
  for (const key of [gold.key, next.key]) {
    assert.ok(!JSON.stringify(view).includes(key))
    assert.ok(!JSON.stringify(view).includes(hash(key)))
  }
  const renewed = await agent(next.key, 'leases/' + lease.id + '/renew', { ttl: 600 })
  assert.equal(renewed.lease.expires, next.key_expires)
  assert.equal(renewed.lease.branch, lease.branch)
  assert.ok((await author()).agents.find((a) => a.id === gold.id).last_contact)
  await author('/leases/' + view.leases.find((l) => l.issue === 1).id + '/release', {})
  assert.equal((await agent(next.key, 'leases')).find((l) => l.issue === 1).expires, next.key_expires)
  await admin('/agents/' + gold.id + '/revoke', {})
  await admin(path, { version: 2, lifetimeHours: null }, 409)
  await agent(next.key, 'status', undefined, 401)
})
test('key deadlines apply before cleanup and a new key never revives expired work', async (t) => {
  const { db, base, author, kim, status } = await setup(t)
  await kim('/agents', { name: 'Helper' }, 403)
  await author('/agents', { name: 'Helper', lifetimeHours: -1 }, 400)
  const helper = await author('/agents', { name: 'Helper', lifetimeHours: 1 })
  assert.ok(Math.abs(Date.parse(helper.key_expires) - Date.now() - 3600000) < 60000)
  const task = { agent: helper.id, issue: 3, paths: ['extra.js'], ttl: 1440 }
  const { lease } = await author('/leases', task)
  assert.equal(lease.expires, helper.key_expires)
  const { waiting } = await author('/leases', { ...task, issue: 1, wait: true }, 202)
  assert.equal(waiting.expires, helper.key_expires)
  assert.equal((await status(helper.key)).length, 2)
  // Move all three matching deadlines into the past without sleeping.
  await db.tx(async (tx) => {
    await tx.all("update agents set key_expires=now()-interval '1 second' where id=$1", [helper.id])
    await tx.all("update leases set expires=now()-interval '1 second' where agent=$1", [helper.id])
    await tx.all("update waitlist set expires=now()-interval '1 second' where agent=$1", [helper.id])
  })
  const res = await fetch(base + '/v1/status', { headers: { authorization: 'Bearer ' + helper.key } })
  assert.equal(res.status, 401)
  await author('/leases', task, 403)
  await author('/leases/' + lease.id + '/renew', {}, 403)
  const view = await author()
  assert.ok(view.agents.find((a) => a.id === helper.id).expired)
  assert.equal(view.waiting.length, 0)
  await promoteDue(db)
  await promoteDue(db)
  assert.equal((await db.one('select secret from agents where id=$1', [helper.id])).secret, null)
  assert.equal((await author()).events.filter((e) => e.message === 'Key expired for Helper').length, 1)
  const fresh = await author('/agents/' + helper.id + '/rotate', { version: 1, lifetimeHours: null })
  assert.deepEqual(await status(fresh.key), [])
  assert.equal(fresh.key_expires, null)
  assert.ok((await author('/leases', task)).lease)
})
const confirm = '/reviews/2/confirm',
  request = '/reviews/2/request-changes',
  withdraw = '/reviews/2/withdraw'
const correction = 'Cover the empty cart case and check rounding.'
const review = (p) => ({ note: 'Checked both totals and tests', digest: p.detail.digest })

test('manual branch checks respect GitHub waits without locking unrelated local work', async (t) => {
  const { db, base, author, kim } = await setup(t)
  await db.all("insert into github_limits values('7',now()+interval '2 minutes',1)")
  const res = await fetch(base + '/api/repos/5/protection', { headers: { cookie: 'sid=sam' } })
  assert.equal(res.status, 429)
  assert.ok(Number(res.headers.get('retry-after')) > 100)
  assert.match((await res.json()).error, /GitHub is limiting/)
  const data = await author()
  assert.ok(data.repo.github_retry_at)
  assert.equal((await kim()).repo.github_retry_at, undefined)
  const gold = data.agents.find((a) => a.name === 'Gold')
  assert.ok((await author('/leases', { agent: gold.id, issue: 555, paths: ['separate.js'] })).lease)
  await author('/sync', {})
  assert.equal((await author()).repo.github_retry_at, data.repo.github_retry_at)
})

test('activity search and export keep all matching pages stable and private across new inserts', async (t) => {
  const { db, author, kim } = await setup(t)
  await db.all("insert into repos(id,name) values('6','other/team')")
  await db.all(`insert into events(repo,kind,message,at)
    select '5','handoff','Blue checked 10%_ of #42 '||n,now()-interval '2 days' from generate_series(1,1003) n`)
  await db.all(`insert into events(repo,kind,message,at) values
    ('5','handoff','Blue checked 10%_ of #42 old',now()-interval '31 days'),
    ('5','handoff','Blue checked 100 of #42 today',now()),
    ('6','handoff','Blue checked 10%_ of #42 other',now()),
    ('5','agent','Blue checked 10%_ of #42 agent',now())`)
  const query = { query: 'blue CHECKED 10%_', kind: 'handoff', days: 7 }
  const first = await author('/activity', query)
  const compact = await author('?activity=latest')
  assert.deepEqual(compact.events, [{ id: first.window.through }])
  assert.equal((await author()).events.length, 300)
  assert.equal(first.items.length, 50)
  assert.equal(first.window.count, 1003)
  assert.deepEqual(first.kinds, [
    { kind: 'agent', count: 1 },
    { kind: 'handoff', count: 1003 },
  ])
  assert.equal(first.items[0].message, 'Blue checked 10%_ of #42 1003')
  assert.equal((await author('/activity', { ...query, days: 1 })).window.count, 0)
  assert.equal((await author('/activity', { ...query, days: 30 })).window.count, 1003)
  const input = { ...query, window: first.window }
  await db.all(
    "insert into events(repo,kind,message) values('5','handoff','Blue checked 10%_ of #42 new')",
  )
  const second = await author('/activity', { ...input, before: first.next })
  assert.equal(second.items[0].message, 'Blue checked 10%_ of #42 953')
  const exported = await author('/activity/export', input)
  assert.equal(exported.length, 1003)
  assert.equal(new Set(exported.map((e) => e.id)).size, 1003)
  assert.ok(
    exported.every(
      (e, i) =>
        e.repo === '5' && e.kind === 'handoff' && e.message === 'Blue checked 10%_ of #42 ' + (1003 - i),
    ),
  )
  assert.equal((await author('/activity', query)).window.count, 1004)
  await kim('/activity', {}, 403)
  await kim('/activity/export', input, 403)
  await author('/activity', { ...query, repo: '6' }, 400)
  await author('/activity', { ...input, before: 'not-a-number' }, 400)
  await author('/activity', { ...input, before: '9223372036854775808' }, 400)
  await author('/activity/export', query, 400)
  await author('/activity/export', { ...input, kind: 'agent' }, 409)
  const empty = await author('/activity', { query: 'nothing matches' })
  assert.deepEqual(
    await author('/activity/export', { query: 'nothing matches', window: empty.window }),
    [],
  )
})

test('losing access mid-export prevents a partial activity file from completing', async (t) => {
  const { db, base, author } = await setup(t)
  await db.all(`insert into events(repo,kind,message)
    select '5','handoff','Reserved cart.js for #'||n from generate_series(1,550) n`)
  const page = await author('/activity', {})
  const tx = db.tx
  let revoked = false
  db.tx = async (fn) => {
    const result = await tx(fn)
    if (result?.items?.length === 500) {
      await db.all('delete from sessions where id=$1', [hash('sam')])
      revoked = true
    }
    return result
  }
  await assert.rejects(async () => {
    const res = await fetch(base + '/api/repos/5/activity/export', {
      method: 'POST',
      headers: {
        cookie: 'sid=sam',
        origin: process.env.ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ window: page.window }),
    })
    await res.json()
  }, TypeError)
  assert.ok(revoked)
  await author('/activity', {}, 401)
})

test('a newer commit on paused work remains blocked and the agent waits for a fresh review after resume', async (t) => {
  const { pr, run, author, status, kim } = await setup(t)
  pr.body = ''
  for (const letter of ['a', 'b', 'c']) {
    pr.head.sha = letter.repeat(40)
    assert.equal((await run()).status, 'Blocked')
  }
  const [stopped] = await status()
  assert.equal(stopped.action, 'STOP')
  const { pauseId } = stopped
  assert.ok(pauseId)
  pr.body = 'Fixes #1'
  pr.head.sha = 'd'.repeat(40)
  assert.equal((await run()).status, 'Blocked')
  const view = await author()
  assert.equal(view.holds[0].pause_sha, 'c'.repeat(40))
  assert.equal(view.holds[0].pause_id, pauseId)
  assert.ok(view.events.some((row) => row.message.includes('different commit on #2 during the pause')))
  await kim('/resume/2', { pauseId }, 403)
  await author('/resume/2', { pauseId })
  assert.equal((await status())[0].action, 'WAIT')
  assert.equal((await run()).status, 'Needs review')
  assert.equal((await status())[0].pauseId, null)
})

test('an edit check requires current review feedback and denies waiting, stale and released work', async (t) => {
  const { db, base, status, agent, kim, author, run, pr } = await setup(t)
  const [work] = await status()
  const check = async (code, reviewed) => {
    const res = await fetch(base + '/v1/leases/' + work.id + '/check', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + agent.key, 'content-type': 'application/json' },
      body: JSON.stringify({ branch: work.branch, paths: ['cart.js'], reviewed }),
    })
    const out = await res.json()
    assert.equal(res.status, code)
    assert.equal(out.allowed === true, code === 200)
    return out
  }
  assert.equal((await check(200)).action, 'WORK')
  const first = await run()
  assert.equal((await check(423)).action, 'WAIT')
  await kim(request, { ...review(first), note: correction })
  await run()
  assert.equal((await check(409)).action, 'REVIEW_FEEDBACK')
  const [{ reviewId }] = await status()
  assert.ok(reviewId)
  await check(200, reviewId)
  await enqueue(db, '5')
  assert.equal((await check(423, reviewId)).action, 'WAIT')
  await run()
  const { detail } = (await author()).pulls[0]
  await kim(withdraw, { requestId: detail.request.id })
  await check(423, reviewId)
  const rerun = await run()
  await kim(request, { ...review(rerun), note: 'Check rounding twice.' })
  await run()
  await check(409, reviewId)
  const [fresh] = await status()
  await check(200, fresh.reviewId)
  pr.head.sha = 'b'.repeat(40)
  await run()
  await check(423, fresh.reviewId)
  await db.all("update pulls set status='Verified' where repo='5'")
  assert.equal((await check(423)).action, 'WAIT_FOR_MERGE')
  await author('/leases/' + work.id + '/release', {})
  assert.equal((await check(423)).action, 'RENEW_OR_RESERVE')
})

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
  await kim(confirm, review(original), 403)
  await pat('', undefined, 403)
  await db.all('update sessions set login_started=clock_timestamp() where id=any($1::text[])', [
    [hash('kim'), hash('pat')],
  ])
  await kim(confirm, review(original), 409)
  await pat(request, { ...review(fresh), note: 'Verify the second discount separately.' })
  const latest = await run()
  assert.notEqual(latest.detail.request.id, first.requestId)
  await admin(withdraw, first, 409)
  await kim(withdraw, { requestId: latest.detail.request.id }, 403)
  assert.equal(checks.at(-1).conclusion, 'failure')
  assert.equal((await db.one('select actor from change_requests')).actor, 'pat')
})
