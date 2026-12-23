import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { connect } from './database.js'
import { validateSettings } from '../server/config.js'
import { application } from '../server/app.js'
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
  assert.throws(() => validateSettings({ NODE_ENV: 'production' }))
  for (const invalid of [
    { DATABASE_URL: 'postgres://remote.test/db' },
    { DATABASE_URL: 'postgres://localhost/db?host=remote.test' },
    { DATABASE_URL: env.DATABASE_URL + '&sslmode=disable' },
    { METRICS_TOKEN: 'bad' },
    { GH_PRIVATE_KEY: 'wrong' },
    { ORIGIN: env.ORIGIN + '/' },
    { WORKERS: '0' },
    { PROXY_HOPS: '-1' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { PORT: '65536' },
  ])
    assert.throws(() => validateSettings({ ...env, ...invalid }))
})
test('the staging registration is private and refuses classroom, AI and paid settings', () => {
  const env = { MODE: 'staging', DATABASE_URL: 'postgresql://db.test/relay?sslmode=verify-full' }
  validateStaging(env)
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
  assert.match(metrics, /relay_stale_repositories 1\n/)
  assert.match(metrics, /relay_waiting_agents 0\n/)
  assert.doesNotMatch(metrics, /sensitive|repository|private|aaaaa/)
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
