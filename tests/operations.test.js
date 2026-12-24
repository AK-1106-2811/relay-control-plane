import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { connect } from './database.js'
import { ownershipTag, validateSettings } from '../server/config.js'
import { application } from '../server/app.js'
import { checkService, permissionGate } from '../server/free.js'
import { drain } from '../server/operations.js'
import { manifest, validateStaging } from '../server/managed.js'

test('live settings require verified remote TLS, valid credentials and safe numeric values', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const env = {
    MODE: 'live',
    NODE_ENV: 'production',
    GH_APP_ID: '123',
    GH_CLIENT_ID: 'client',
    GH_CLIENT_SECRET: 'fixture',
    GH_WEBHOOK_SECRET: 'x'.repeat(40),
    GH_APP_SLUG: 'example',
    GH_PRIVATE_KEY: privateKey
      .export({ format: 'pem', type: 'pkcs8' })
      .toString()
      .replaceAll('\n', '\\n'),
    ORIGIN: 'https://example.org',
    DATABASE_URL: 'postgresql://db.test/relay?sslmode=verify-full',
  }
  assert.deepEqual(validateSettings(env), { demo: false })
  const free = { ...env, RELAY_PUBLIC_FREE: 'true' }
  assert.deepEqual(validateSettings(free), { demo: false })
  for (const change of [
    { MODE: 'demo' },
    { RELAY_REPO_ID: '42' },
    { RELAY_OWNER_ID: '91' },
    { MODEL_KEY: 'x' },
    { BILLING_MODE: 'stripe' },
    { STRIPE_SECRET_KEY: 'x' },
    { RELAY_STAGING_HOLD: 'true' },
    { RELAY_PUBLIC_FREE: 'yes' },
  ])
    assert.throws(() => validateSettings({ ...free, ...change }), /public free|RELAY_PUBLIC_FREE/i)
  assert.throws(() => validateStaging({ ...free, MODE: 'staging' }), /public free/i)
  assert.throws(() => validateSettings({ NODE_ENV: 'production' }))
  for (const invalid of [
    { DATABASE_URL: 'postgres://remote.test/db' },
    { DATABASE_URL: 'postgres://localhost/db?host=remote.test' },
    { DATABASE_URL: env.DATABASE_URL + '&sslmode=disable' },
    { METRICS_TOKEN: 'bad' },
    { RELAY_STAGING_REVIEWER_ID: '21' },
    { GH_PRIVATE_KEY: 'wrong' },
    { ORIGIN: env.ORIGIN + '/' },
    { WORKERS: '0' },
    { PROXY_HOPS: '-1' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { PORT: '65536' },
  ])
    assert.throws(() => validateSettings({ ...env, ...invalid }))
})
test('free hosting refuses another service database, and preserves its app and origin across restarts', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  const env = { RELAY_PUBLIC_FREE: 'true', ORIGIN: 'https://example.org', GH_APP_ID: '42' }
  await db.all("insert into repos(id,name) values('8','test/project')")
  await assert.rejects(checkService(db, env), /fresh dedicated/)
  await db.all("delete from repos where id='8'")
  await Promise.all([checkService(db, env), checkService(db, env)])
  for (const change of [
    { RELAY_PUBLIC_FREE: 'false' },
    { ORIGIN: 'https://other.example.org' },
    { GH_APP_ID: '55' },
  ])
    await assert.rejects(checkService(db, { ...env, ...change }), /different public free/)
  assert.equal((await db.all('select * from free_service')).length, 1)
})

test('public reviewer read cache expires and never authorizes another session or a write', async () => {
  let now = 0,
    permission = 'write',
    calls = 0
  const gate = permissionGate(
    { one: async () => undefined, all: async () => [] },
    async () => async () => {
      calls++
      return { user: { id: 8 }, permission }
    },
    () => now,
  )
  const req = {
    method: 'GET',
    repo: { id: '2', name: 'org/cart', role: 'reviewer', installation: '7' },
    sessionId: 'session',
    user: { userId: '8', login: 'alex' },
  }
  await gate(req)
  permission = 'read'
  now = 59000
  await gate(req)
  assert.equal(calls, 1)
  await assert.rejects(gate({ ...req, sessionId: 'other' }), { status: 403 })
  now = 60000
  await assert.rejects(gate(req), { status: 403 })
  permission = 'admin'
  await gate(req)
  permission = 'read'
  await assert.rejects(gate({ ...req, method: 'POST' }), { status: 403 })
})
test('site ownership is opt-in, operator-only and excluded from the classroom and demo', () => {
  const value = 'test-owner_123456789'
  const env = { MODE: 'staging', RELAY_GOOGLE_SITE_VERIFICATION: value }
  const expected = `<meta name="google-site-verification" content="${value}">`
  assert.equal(ownershipTag(env), expected)
  assert.equal(ownershipTag({ ...env, MODE: 'live' }), expected)
  assert.equal(ownershipTag({ MODE: 'live' }), '')
  assert.equal(ownershipTag({ ...env, MODE: 'demo' }), '')
  assert.equal(ownershipTag({ ...env, PRACTICE_BRANCH: 'relay-lab/lesson' }), '')
  for (const invalid of ['short', 'q'.repeat(129), expected, value + '" onload="bad', value + '\n']) {
    assert.throws(
      () => validateStaging({ ...env, RELAY_GOOGLE_SITE_VERIFICATION: invalid }),
      (err) => err.message.includes('RELAY_GOOGLE_SITE_VERIFICATION') && !err.message.includes(invalid),
    )
  }
})

test('the staging registration is private and refuses classroom, AI and paid settings', () => {
  const env = { MODE: 'staging', DATABASE_URL: 'postgresql://db.test/relay?sslmode=verify-full' }
  validateStaging(env)
  const invite = { ...env, RELAY_OWNER_ID: '42', RELAY_REPO_ID: '8', RELAY_STAGING_REVIEWER_ID: '21' }
  validateStaging(invite)
  for (const bad of [
    { RELAY_OWNER_ID: '' },
    { RELAY_REPO_ID: '' },
    { RELAY_STAGING_REVIEWER_ID: '42' },
    { RELAY_STAGING_REVIEWER_ID: '21,22' },
    { RELAY_REPO_ID: '0' },
  ])
    assert.throws(() => validateStaging({ ...invite, ...bad }), /Staging review needs/)
  for (const invalid of [{ WORKERS: '0' }, { DB_POOL: '0' }, { METRICS_TOKEN: 'weak' }])
    assert.throws(() => validateStaging({ ...env, ...invalid }))
  for (const key of [
    'PRACTICE_BRANCH',
    'STRIPE_SECRET_KEY',
    'MODEL_NAME',
    'MODEL_KEY',
    'MODEL_URL',
    'BILLING_MODE',
  ]) {
    assert.throws(() => validateStaging({ ...env, [key]: 'enabled' }))
  }
  const spec = manifest('https://relay.example.com', '1234', true)
  assert.equal(spec.public, false)
  assert.equal(spec.default_permissions.contents, 'read')
  assert.deepEqual(spec.default_events, ['pull_request', 'issues', 'check_run', 'push'])
  assert.deepEqual(spec.default_permissions, {
    checks: 'write',
    contents: 'read',
    issues: 'read',
    pull_requests: 'read',
  })
  assert.ok(spec.default_events.includes('push'))
  assert.ok(!manifest(spec.url, '1234').default_events.includes('push'))
})
test('readiness fails closed, liveness stays up and monitoring exposes aggregate counts only', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await db.all("insert into repos(id,name) values ('123','private/repository')")
  await db.all(
    "insert into github_limits(installation,retry_at) values('sensitive',now()+interval '1 minute')",
  )
  await db.all("update repos set created=now()-interval '1 hour' where id='123'")
  await db.all(
    "insert into jobs(repo,target,attempts,error,due) values ('123','sync',2,'sensitive detail',now()-interval '100 seconds')",
  )
  let offline = false
  const secret = 'a'.repeat(40)
  process.env.METRICS_TOKEN = secret
  const app = application(
    {
      ...db,
      one: async (...args) => {
        if (offline) throw Error('sensitive detail')
        return db.one(...args)
      },
    },
    false,
    undefined,
    null,
  )
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const get = (path, auth = '') =>
    fetch('http://127.0.0.1:' + server.address().port + path, { headers: { authorization: auth } })
  assert.equal((await get('/readyz')).status, 200)
  assert.equal((await get('/metrics')).status, 404)
  assert.equal((await get('/metrics', 'Bearer wrong')).status, 404)
  const r = await get('/metrics', 'Bearer ' + secret)
  assert.equal(r.status, 200)
  assert.ok(r.headers.get('x-request-id'))
  const metrics = await r.text()
  assert.match(metrics, /relay_retrying_jobs 1\n/)
  assert.match(metrics, /relay_github_limited_installations 1\n/)
  assert.match(metrics, /relay_github_waiting_jobs 0\n/)
  assert.ok(Number(metrics.match(/relay_oldest_due_seconds (\d+)/)[1]) >= 100)
  assert.match(metrics, /relay_stale_repositories 1\n/)
  assert.match(metrics, /relay_waiting_agents 0\n/)
  assert.doesNotMatch(metrics, /sensitive|repository|private|aaaaa/)
  await db.all("update repos set installation='sensitive' where id='123'")
  const readMetrics = async () => (await get('/metrics', 'Bearer ' + secret)).text()
  const waiting = await readMetrics()
  assert.match(waiting, /relay_github_waiting_jobs 1\n/)
  assert.match(waiting, /relay_oldest_due_seconds 0\n/)
  await db.all("insert into repos(id,name,installation) values ('124','other/repository','other')")
  await db.all(`insert into jobs(repo,target,due,owner,until_time) values
    ('124','sync',now()-interval '500 seconds',null,null),
    ('123','running',now()-interval '1 hour',gen_random_uuid(),now()+interval '1 hour')`)
  const mixed = await readMetrics()
  assert.match(mixed, /relay_github_waiting_jobs 1\n/)
  assert.match(mixed, /relay_running_jobs 1\n/)
  assert.ok(Number(mixed.match(/relay_oldest_due_seconds (\d+)/)[1]) >= 500)
  await db.all("update github_limits set retry_at=now()-interval '1 minute'")
  const resumed = await readMetrics()
  assert.match(resumed, /relay_github_waiting_jobs 0\n/)
  assert.match(resumed, /relay_github_limited_installations 0\n/)
  offline = true
  const failed = await get('/healthz')
  assert.equal(failed.status, 503)
  assert.deepEqual(await failed.json(), { ok: false })
  assert.equal((await get('/livez')).status, 200)
  offline = false
  assert.equal((await get('/healthz')).status, 200)
  app.locals.draining = true
  assert.equal((await get('/readyz')).status, 503)
  assert.equal((await get('/livez')).status, 200)
})
test('shutdown waits for HTTP requests and background work, and closes the pool once', async () => {
  let done
  const calls = []
  const server = {
    close: (cb) => {
      done = cb
    },
  }
  const stop = drain(server, [async () => calls.push('workers')], {
    close: async () => calls.push('db'),
  })
  const first = stop()
  assert.equal(first, stop())
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(calls, ['workers'])
  done()
  await first
  assert.deepEqual(calls, ['workers', 'db'])
})
