import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { application } from '../server/app.js'
import { connect, hash } from './database.js'
import { maintain, runOne } from '../server/worker.js'
import { register } from '../server/github.js'

async function fixture(t, free = false) {
  const db = await connect()
  Object.assign(process.env, {
    ORIGIN: 'https://relay.example.org',
    GH_CLIENT_ID: 'fixture-app',
    GH_CLIENT_SECRET: 'fixture-secret',
    GH_WEBHOOK_SECRET: 'fixture-hook',
    RELAY_OWNER_ID: '',
    RELAY_REPO_ID: '',
    MODE: 'live',
    RELAY_PUBLIC_FREE: String(free),
    GH_APP_SLUG: 'relay-fixture',
    RELAY_STAGING_REVIEWER_ID: '',
    PRACTICE_BRANCH: '',
  })
  const server = application(db, false, undefined, null, async (repo) => async (path) => {
    fake.checks.push([repo.installation, repo.id, path])
    if (fake.offline) throw Error('No connection')
    if (path === '')
      return { id: Number(repo.id), full_name: repo.name, default_branch: 'main', ...fake.remote }
    if (fake.members) return fake.members[path]
    return { user: { id: fake.admin.id }, permission: 'admin', ...fake.permission }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await db.close()
  })
  const local = globalThis.fetch
  const base = 'http://127.0.0.1:' + server.address().port
  const read = (path, cookie = '', opts = {}) =>
    local(base + path, {
      redirect: 'manual',
      ...opts,
      headers: { cookie, ...opts.headers },
    })
  const admin = { login: 'sam', id: 21 }
  const calls = []
  const fake = { admin, ok: true, checks: [] }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url)
    if (path.origin === 'https://github.com' && path.pathname === '/login/oauth/access_token') {
      calls.push(JSON.parse(options.body))
      if (fake.beforeToken) await fake.beforeToken()
      return fake.ok
        ? Response.json({ access_token: 'fixture-token' })
        : Response.json({ error: 'bad_verification_code' })
    }
    assert.equal(path.origin, 'https://api.github.com')
    assert.equal(options.headers.authorization, 'Bearer fixture-token')
    if (path.pathname === '/user') return Response.json(admin)
    if (path.pathname === '/user/installations')
      return Response.json({ installations: fake.installations ?? [{ id: 40 }] })
    if (path.pathname === '/user/installations/41/repositories')
      return Response.json({
        repositories: [
          { id: 11, full_name: 'other/cart', default_branch: 'main', permissions: { admin: true } },
          {
            id: 12,
            full_name: 'other/archived',
            default_branch: 'main',
            archived: true,
            permissions: { admin: true },
          },
        ],
      })
    assert.equal(path.pathname, '/user/installations/40/repositories')
    if (fake.duringList) await fake.duringList()
    return Response.json({
      repositories: [
        { id: 8, full_name: 'org/a', default_branch: 'main', permissions: fake.role ?? { admin: true } },
        { id: 9, full_name: 'org/b', default_branch: 'main', permissions: { push: true } },
        { id: 10, full_name: 'org/c', permissions: { pull: true } },
      ],
    })
  })
  async function start(url = '/auth/github') {
    const response = await read(url)
    assert.equal(response.status, 302)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const authorize = new URL(response.headers.get('location'))
    assert.equal(authorize.origin + authorize.pathname, 'https://github.com/login/oauth/authorize')
    const cookie = response.headers.get('set-cookie')
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=600'])
      assert.ok(cookie.includes(flag))
    const proof = cookie.split(';')[0]
    assert.match(proof, /^__Host-relay-login=[a-zA-Z0-9_-]{43}$/)
    const verifier = proof.split('=')[1]
    const params = authorize.searchParams
    assert.equal(params.get('redirect_uri'), 'https://relay.example.org/auth/callback')
    assert.equal(params.get('code_challenge_method'), 'S256')
    assert.equal(params.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'))
    assert.ok(!authorize.href.includes(verifier))
    const state = params.get('state')
    const path = '/auth/callback?state=' + state
    return {
      proof,
      verifier,
      state,
      path,
      finish: (cookie = proof) => read(path + '&code=sample', cookie),
    }
  }
  async function login() {
    const result = await (await start()).finish()
    assert.equal(result.headers.get('location'), '/')
    assert.equal(result.status, 303)
    const cookie = result.headers.getSetCookie().find((x) => x.startsWith('sid='))
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=900'])
      assert.ok(cookie.includes(flag))
    return cookie.split(';')[0]
  }
  const revoke = (delivery, signed) =>
    webhook('github_app_authorization', { action: 'revoked', sender: { id: 21 } }, delivery, signed)
  async function webhook(event, payload, delivery = randomUUID(), signed = true) {
    const body = JSON.stringify(payload)
    return read('/webhooks/github', '', {
      method: 'POST',
      body,
      headers: {
        'content-type': 'application/json',
        'x-github-event': event,
        'x-github-delivery': delivery,
        'x-hub-signature-256':
          'sha256=' +
          createHmac('sha256', signed ? 'fixture-hook' : 'wrong')
            .update(body)
            .digest('hex'),
      },
    })
  }
  const logout = (cookie, body) =>
    read('/api/logout', cookie, {
      method: 'POST',
      headers: { origin: process.env.ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  return { db, read, start, login, calls, fake, logout, revoke, webhook }
}

test('public setup discards URL claims, requires fresh sign-in and only connects a selected admin repository', async (t) => {
  const { read, start, login, fake, db } = await fixture(t, true)
  const setup = await read('/install/complete?installation_id=999&return_to=https://example.org')
  assert.equal(setup.status, 303)
  assert.equal(setup.headers.get('location'), '/auth/github?setup=1')
  assert.equal(setup.headers.get('set-cookie'), null)
  assert.equal((await (await read('/api/me')).json()).publicFree, true)
  fake.installations = []
  const first = await login()
  const me = async (sid) => (await read('/api/me', sid)).json()
  const empty = await me(first)
  assert.equal(empty.installationState, 'missing')
  assert.equal(empty.install, 'https://github.com/apps/relay-fixture/installations/new')
  assert.deepEqual(empty.repos, [])
  fake.installations = [{ id: 40, suspended_at: '2026-01-01' }]
  assert.equal((await me(await login())).installationState, 'suspended')
  fake.installations = [{ id: 40 }, { id: 41 }]
  const attempt = await start(setup.headers.get('location'))
  const result = await attempt.finish(attempt.proof + '; ' + first)
  assert.equal(result.headers.get('location'), '/?setup=github')
  assert.equal((await read('/api/me', first)).status, 401)
  const sid = result.headers
    .getSetCookie()
    .find((c) => c.startsWith('sid='))
    .split(';')[0]
  const u = await me(sid)
  assert.deepEqual(
    u.repos.map((r) => r.id),
    ['8', '11'],
  )
  assert.deepEqual(u.connected, [])
  assert.deepEqual([u.provider, u.billing, u.practiceAvailable], [null, null, false])
  for (const path of ['/login-lab.html', '/login-lab.js'])
    assert.equal((await read(path, sid)).status, 410)
  const post = (id, verifier = 'core') =>
    read('/api/repos/' + id + '/connect', sid, {
      method: 'POST',
      headers: { origin: process.env.ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ verifier }),
    })
  for (const id of [9, 10, 12, 999]) assert.equal((await post(id)).status, 403)
  assert.equal((await post(11, 'model')).status, 409)
  assert.deepEqual(await db.all('select id from repos'), [])
  fake.remote = { has_issues: false }
  assert.equal((await post(11)).status, 409)
  fake.remote = {}
  assert.equal((await post(11)).status, 200)
  assert.deepEqual((await me(sid)).connected, ['11'])
  assert.deepEqual(await db.all('select id,installation,verifier from repos'), [
    { id: '11', installation: '41', verifier: 'core' },
  ])
  assert.deepEqual(await db.all('select repo from jobs'), [{ repo: '11' }])
  assert.ok(fake.checks.every(([installation, id]) => installation === '41' && id === '11'))
  assert.equal((await read('/api/repos/11', sid)).status, 200)
  const count = fake.checks.length
  assert.equal((await read('/api/repos/11', sid)).status, 200)
  assert.equal(fake.checks.length, count)
  fake.admin.id = 22
  fake.admin.login = 'pat'
  fake.installations = [{ id: 40 }]
  const other = await login()
  assert.deepEqual((await me(other)).connected, [])
  assert.equal((await read('/api/repos/11', other)).status, 403)
  fake.admin.id = 21
  fake.admin.login = 'sam'
  const edit = () =>
    read('/api/repos/11/agents', sid, {
      method: 'POST',
      headers: { origin: process.env.ORIGIN, 'content-type': 'application/json' },
      body: '{"name":"Blue"}',
    })
  fake.offline = true
  assert.equal((await edit()).status, 503)
  fake.offline = false
  fake.permission = { permission: 'write' }
  assert.equal((await edit()).status, 403)
  assert.equal((await read('/api/me', sid)).status, 401)
  assert.equal((await read('/api/me', other)).status, 200)
  assert.deepEqual(await db.all('select id from agents'), [])
})

test('public setup checks repository and user identity again and refuses a different or archived target', async (t) => {
  const { login, read, db, fake } = await fixture(t, true)
  for (const [remote, permission] of [
    [{ id: 22 }, {}],
    [{ archived: true }, {}],
    [{ full_name: 'other/cart' }, {}],
    [{}, { user: { id: 22 } }],
  ]) {
    Object.assign(fake, { remote, permission })
    const sid = await login()
    assert.equal(
      (
        await read('/api/repos/8/connect', sid, {
          method: 'POST',
          headers: { origin: process.env.ORIGIN, 'content-type': 'application/json' },
          body: '{"verifier":"core"}',
        })
      ).status,
      403,
    )
    assert.equal((await read('/api/me', sid)).status, 401)
  }
  assert.deepEqual(await db.all('select id from repos'), [])
})

test('free team lifecycle keeps approvals tied to a commit and retires both agent keys on removal', async (t) => {
  const { read, fake, login, webhook, db } = await fixture(t, true)
  fake.members = {
    '/collaborators/sam/permission': { user: { id: 21 }, permission: 'admin' },
    '/collaborators/pat/permission': { user: { id: 22 }, permission: 'write' },
  }
  const owner = await login()
  const post = async (sid, path, body, status = 200) => {
    const response = await read('/api/repos/8/' + path, sid, {
      method: 'POST',
      headers: { origin: process.env.ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, status, path)
    return response.json()
  }
  await post(owner, 'connect', { verifier: 'core' })
  Object.assign(fake.admin, { login: 'pat', id: 22 })
  fake.role = { push: true }
  const early = await login()
  await post(owner, 'team', { enabled: true, independent: true })
  assert.equal((await read('/api/repos/8', early)).status, 403)
  const reviewer = await login()
  await post(reviewer, 'agents', { name: 'Unwanted' }, 403)
  const { key: blue } = await post(owner, 'agents', { name: 'Blue' })
  const { key: gold } = await post(owner, 'agents', { name: 'Gold' })
  const reserve = (key, issue) =>
    read('/v1/leases', '', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ issue, paths: ['cart.js'], wait: true }),
    })
  const first = await reserve(blue, 1)
  assert.equal(first.status, 200)
  const { lease } = await first.json()
  assert.equal((await reserve(gold, 2)).status, 202)
  const repository = { id: 8, full_name: 'org/a', default_branch: 'main' }
  const pr = {
    number: 42,
    state: 'open',
    title: 'Round totals',
    body: 'Fixes #1',
    user: { id: 21 },
    changed_files: 1,
    head: { repo: repository, ref: lease.branch, sha: 'a'.repeat(40) },
    base: { repo: repository, ref: 'main', sha: 'b'.repeat(40) },
  }
  const send = async (action) => {
    const result = await webhook('pull_request', {
      action,
      repository,
      installation: { id: 40 },
      number: pr.number,
      pull_request: pr,
    })
    assert.equal(result.status, 202)
  }
  const checks = []
  const client = async () => async (path, method, data) => {
    if (path.startsWith('/pulls?')) return [pr]
    if (path === '/pulls/42') return pr
    if (path.startsWith('/pulls/42/files?'))
      return [
        {
          filename: 'cart.js',
          status: 'added',
          additions: 1,
          deletions: 0,
          patch: '@@ -0,0 +1 @@\n+const total = Math.round(price - discount)',
        },
      ]
    if (path === '/issues/1')
      return { number: 1, state: 'open', title: 'Round the total after discounts' }
    if (path === '/check-runs') return { id: checks.push(data) }
    if (method === 'PATCH') return Object.assign(checks.at(-1), data)
    throw Error(path)
  }
  const check = async (expected) => {
    const before = checks.length
    await db.all("update jobs set due=now() where repo='8'")
    await runOne(db, client)
    assert.deepEqual(await db.all("select error from jobs where repo='8'"), [])
    assert.ok(checks.length > before)
    assert.equal(checks.at(-1).head_sha, pr.head.sha)
    assert.equal(checks.at(-1).conclusion, expected)
  }
  const approval = async () => {
    const inbox = await (await read('/api/repos/8', reviewer)).json()
    assert.equal(inbox.reviewOnly, true)
    assert.equal(inbox.agents, undefined)
    assert.equal(inbox.pulls[0].sha, pr.head.sha)
    return { digest: inbox.pulls[0].detail.digest, note: 'Checked that rounding follows the discount.' }
  }
  await send('opened')
  await check('failure')
  const review = 'reviews/42/confirm'
  const old = await approval()
  await post(owner, review, old, 403)
  await post(reviewer, review, old)
  await check('success')
  pr.head.sha = 'c'.repeat(40)
  await send('synchronize')
  await check('failure')
  await post(reviewer, review, old, 409)
  await post(reviewer, review, await approval())
  await check('success')
  const removed = await webhook('installation_repositories', {
    action: 'removed',
    installation: { id: 40 },
    repositories_removed: [repository],
  })
  assert.equal(removed.status, 202)
  for (const sid of [owner, reviewer]) assert.equal((await read('/api/me', sid)).status, 401)
  Object.assign(fake.admin, { login: 'sam', id: 21 })
  fake.role = { admin: true }
  const fresh = await login()
  await post(fresh, 'connect', { verifier: 'core' })
  for (const key of [blue, gold]) assert.equal((await reserve(key, 1)).status, 401)
  const clean = await (await read('/api/repos/8', fresh)).json()
  assert.deepEqual(clean.agents, [])
  assert.deepEqual(clean.pulls, [])
  assert.equal(clean.repo.team_reviews, false)
  assert.ok(await db.one("select 1 from workspace_history where repo='8' and kind='pulls'"))
})

test('repository removal during sign-in rejects stale permissions even before the first connection', async (t) => {
  const { db, read, start, login, fake, webhook } = await fixture(t)
  const event = (id) => ({
    action: 'removed',
    installation: { id: 40 },
    repositories_removed: [{ id }],
  })
  const delivery = randomUUID()
  const prior = await login()
  fake.duringList = async () => {
    assert.equal((await webhook('installation_repositories', event(8), delivery)).status, 202)
  }
  const response = await (await start()).finish()
  assert.equal(response.headers.get('location'), '/?signin=expired')
  assert.equal((await read('/api/me', prior)).status, 401)
  assert.deepEqual(await db.all('select id from sessions'), [])
  // GitHub lists the repository again after a fresh grant. Replays and changes
  // to unrelated repositories on the same installation must not block it.
  const current = await login()
  fake.duringList = async () => {
    await webhook('installation_repositories', event(11))
  }
  await login()
  assert.equal((await read('/api/me', current)).status, 200)
})

test('suspension, uninstall and replacement stop old callbacks without touching the new installation', async (t) => {
  const { db, start, fake, webhook } = await fixture(t)
  const repo = { id: '8', installation: '40', name: 'org/a', branch: 'main' }
  for (const action of ['suspend', 'deleted']) {
    fake.duringList = async () => {
      await webhook('installation', { action, installation: { id: 40 } })
    }
    assert.equal((await (await start()).finish()).headers.get('location'), '/?signin=expired')
  }
  await register(db, repo)
  fake.duringList = () => register(db, { ...repo, installation: '41' })
  assert.equal((await (await start()).finish()).headers.get('location'), '/?signin=expired')
  assert.equal((await db.one("select installation from repos where id='8'")).installation, '41')
  assert.deepEqual(await db.all('select id from sessions'), [])
})

test('a stale lesson login rolls back automatic registration and its queued work', async (t) => {
  const { db, start, webhook, fake, login } = await fixture(t)
  Object.assign(process.env, {
    RELAY_OWNER_ID: '21',
    RELAY_REPO_ID: '8',
    PRACTICE_BRANCH: 'relay-lab/lesson',
  })
  fake.duringList = async () => {
    await webhook('installation_repositories', {
      installation: { id: 40 },
      action: 'removed',
      repositories_removed: [{ id: 8 }, { id: 8 }, { id: 12 }],
    })
  }
  assert.equal((await (await start()).finish()).headers.get('location'), '/?signin=expired')
  for (const table of ['repos', 'jobs', 'sessions'])
    assert.deepEqual(await db.all(`select * from ${table}`), [])
  delete fake.duringList
  await login()
  assert.deepEqual(await db.all('select repo from jobs'), [{ repo: '8' }])
  await db.all(
    "update installation_revocations set revoked_at=now()-interval '25 hours' where repo='12'",
  )
  await maintain(db)
  assert.deepEqual(await db.all('select repo from installation_revocations'), [{ repo: '8' }])
})

test('GitHub login binds the browser proof to a single attempt and rotates the old session', async (t) => {
  const { read, start, login, calls, db } = await fixture(t)
  const old = await login()
  const first = await start(),
    next = await start()
  assert.equal((await first.finish(next.proof)).headers.get('location'), '/?signin=expired')
  assert.equal((await next.finish('')).headers.get('location'), '/?signin=expired')
  assert.equal(calls.length, 1)
  const res = await next.finish(next.proof + '; ' + old)
  assert.equal(res.headers.get('location'), '/')
  assert.equal(calls[1].code_verifier, next.verifier)
  assert.equal(calls[1].redirect_uri, 'https://relay.example.org/auth/callback')
  assert.equal((await next.finish()).headers.get('location'), '/?signin=expired')
  assert.equal(calls.length, 2)
  assert.equal((await read('/api/me', old)).status, 401)
  const sid = res.headers
    .getSetCookie()
    .find((x) => x.startsWith('sid='))
    .split(';')[0]
  const profile = await (await read('/api/me', sid)).json()
  assert.equal(profile.login, 'sam')
  assert.deepEqual(
    profile.repos.map((r) => r.name),
    ['org/a'],
  )
  const stored = await db.one('select * from sessions')
  assert.equal(stored.id, hash(sid.slice(4)))
  assert.deepEqual(
    stored.profile.repos.map((r) => r.role),
    ['admin', 'reviewer'],
  )
  for (const secret of [next.verifier, 'fixture-token', 'fixture-secret', next.state])
    assert.ok(!JSON.stringify(stored).includes(secret))
})

test('a new team grant requires a later GitHub login, even for pending callbacks, only in that repo', async (t) => {
  const { db, read, start, login } = await fixture(t)
  await db.all(`insert into repos(id,name,installation,team_reviews) values
    ('8','org/a','40',false),('9','org/b','40',true)`)
  const old = await login()
  const pending = await start()
  const list = async (cookie) => (await (await read('/api/me', cookie)).json()).repos.map((r) => r.id)
  assert.deepEqual(await list(old), ['8', '9'])
  await db.all("update repos set review_enabled_at=clock_timestamp() where id='9'")
  const response = await pending.finish()
  const stale = response.headers
    .getSetCookie()
    .find((h) => h.startsWith('sid='))
    .split(';')[0]
  for (const cookie of [old, stale]) {
    assert.deepEqual(await list(cookie), ['8'])
    assert.equal((await read('/api/repos/9', cookie)).status, 403)
    assert.equal((await read('/api/repos/8', cookie)).status, 200)
  }
  const current = await login()
  assert.deepEqual(await list(current), ['8', '9'])
  assert.equal((await read('/api/repos/9', current)).status, 200)
})

test('the optional staging invitation limits a second user to one review inbox and rechecks removal', async (t) => {
  const { db, read, start, login, fake } = await fixture(t)
  Object.assign(process.env, { MODE: 'staging', RELAY_OWNER_ID: '42', RELAY_REPO_ID: '8' })
  const denied = async () =>
    assert.equal((await (await start()).finish()).headers.get('location'), '/?signin=restricted')
  await denied()
  process.env.RELAY_STAGING_REVIEWER_ID = '21'
  process.env.RELAY_REPO_ID = '10'
  await denied()
  process.env.RELAY_REPO_ID = '8'
  await db.all("insert into repos(id,name,installation) values('8','org/a','40'),('9','org/b','40')")
  const cookie = await login()
  const profile = async (sid) => (await read('/api/me', sid)).json()
  const pending = await profile(cookie)
  assert.deepEqual(pending.repos, [])
  assert.equal(pending.install, null)
  assert.equal(pending.stagingReviewer, true)
  await db.all('update repos set team_reviews=true,review_enabled_at=clock_timestamp()')
  assert.equal((await read('/api/repos/8', cookie)).status, 403)
  const reviewer = await login()
  assert.deepEqual(
    (await profile(reviewer)).repos.map((r) => [r.id, r.role]),
    [['8', 'reviewer']],
  )
  assert.equal((await (await read('/api/repos/8', reviewer)).json()).reviewOnly, true)
  assert.equal((await read('/api/repos/9', reviewer)).status, 403)
  assert.equal((await read('/api/adapter', reviewer)).status, 403)
  const edit = await read('/api/repos/8/team', reviewer, {
    method: 'POST',
    headers: { origin: process.env.ORIGIN, 'content-type': 'application/json' },
    body: '{"enabled":false}',
  })
  assert.equal(edit.status, 403)
  fake.admin.id = 42
  const owner = await login()
  assert.deepEqual(
    (await profile(owner)).repos.map((r) => [r.id, r.role]),
    [['8', 'admin']],
  )
  fake.admin.id = 57
  await denied()
  process.env.RELAY_STAGING_REVIEWER_ID = ''
  assert.equal((await read('/api/me', reviewer)).status, 403)
  assert.equal((await read('/api/repos/8', reviewer)).status, 403)
  assert.equal((await read('/api/repos/8', owner)).status, 200)
})

test('failed, cancelled, restricted and expired sign-ins return fixed messages without a session', async (t) => {
  const { start, read, fake, calls, db } = await fixture(t)
  const first = await start()
  const denied = await read(first.path + '&error=access_denied&error_description=private', first.proof)
  assert.equal(denied.headers.get('location'), '/?signin=cancelled')
  assert.equal((await first.finish()).headers.get('location'), '/?signin=expired')
  const stale = await start()
  await db.all("update login_attempts set started=now()-interval '11 minutes'")
  assert.equal((await stale.finish()).headers.get('location'), '/?signin=expired')
  assert.equal(calls.length, 0)
  fake.ok = false
  assert.equal((await (await start()).finish()).headers.get('location'), '/?signin=expired')
  fake.ok = true
  process.env.RELAY_OWNER_ID = '42'
  assert.equal((await (await start()).finish()).headers.get('location'), '/?signin=restricted')
  await maintain(db)
  assert.equal((await db.all('select * from login_attempts')).length, 0)
  assert.equal((await db.all('select * from sessions')).length, 0)
})

test('sign out everywhere closes only this user’s sessions and pending sign-ins', async (t) => {
  const { login, read, logout, fake, start } = await fixture(t)
  const a = await login(),
    b = await login()
  fake.admin.id = 32
  const other = await login()
  fake.admin.id = 21
  assert.equal((await logout(a, {})).status, 200)
  assert.equal((await read('/api/me', a)).status, 401)
  assert.equal((await read('/api/me', b)).status, 200)
  const c = await login(),
    pending = await start()
  assert.equal((await logout(b, { everywhere: true, userId: '32' })).status, 400)
  assert.equal((await logout(b, { everywhere: true })).status, 200)
  for (const key of [b, c]) assert.equal((await read('/api/me', key)).status, 401)
  assert.equal((await read('/api/me', other)).status, 200)
  assert.equal((await pending.finish()).headers.get('location'), '/?signin=expired')
  assert.equal((await read('/api/me', await login())).status, 200)
})

test('a signed GitHub revocation also stops an in-flight callback and duplicate deliveries are harmless', async (t) => {
  const { login, read, revoke, fake, start } = await fixture(t)
  const a = await login()
  const delivery = randomUUID()
  assert.equal((await revoke(delivery, false)).status, 401)
  assert.equal((await read('/api/me', a)).status, 200)
  fake.beforeToken = async () =>
    assert.deepEqual(await (await revoke(delivery)).json(), { result: 'revoked' })
  assert.equal((await (await start()).finish()).headers.get('location'), '/?signin=expired')
  assert.equal((await read('/api/me', a)).status, 401)
  delete fake.beforeToken
  const b = await login()
  assert.deepEqual(await (await revoke(delivery)).json(), { result: 'duplicate' })
  assert.equal((await read('/api/me', b)).status, 200)
})
