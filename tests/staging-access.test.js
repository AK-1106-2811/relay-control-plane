import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { once } from 'node:events'
import { get as request } from 'node:http'
import express from 'express'
import { application } from '../server/app.js'
import { stagingAccess, validateStaging } from '../server/managed.js'
import { addAgent } from '../server/leases.js'
import { hash } from '../server/db.js'
import { connect } from './database.js'

test('only the configured staging host serves the exact Google file during and after a hold', async (t) => {
  const name = 'google0123456789abcdef.html'
  const env = {
    MODE: 'staging',
    ORIGIN: 'https://fixture.example.org',
    DATABASE_URL: 'postgresql://localhost/test',
    RELAY_STAGING_GOOGLE_FILE: name,
  }
  validateStaging(env)
  for (const bad of ['../' + name, name + '?a', name + '<script>', 'index.html', name + '\n'])
    assert.throws(
      () => validateStaging({ ...env, RELAY_STAGING_GOOGLE_FILE: bad }),
      /Invalid RELAY_STAGING_GOOGLE_FILE/,
    )
  for (const options of [
    { RELAY_STAGING_HOLD: 'true' },
    { RELAY_STAGING_HOLD: 'false' },
    { RELAY_STAGING_GOOGLE_FILE: '' },
    { MODE: 'demo' },
  ]) {
    const app = express()
    stagingAccess(app, { ...env, ...options })
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const get = (path, host = 'fixture.example.org') =>
      new Promise((resolve, reject) => {
        request(
          'http://127.0.0.1:' + server.address().port + '/' + path,
          { headers: { Host: host, 'X-Forwarded-Host': 'fixture.example.org' } },
          (res) => {
            let body = ''
            res.setEncoding('utf8')
            res.on('data', (part) => (body += part))
            res.on('error', reject)
            res.on('end', () => resolve({ body, status: res.statusCode, headers: res.headers }))
          },
        ).on('error', reject)
      })
    const result = await get(name)
    if (options.RELAY_STAGING_HOLD) {
      assert.equal(result.status, 200)
      assert.equal(result.body, 'google-site-verification: ' + name)
      assert.equal(result.headers['set-cookie'], undefined)
      assert.equal(result.headers['cache-control'], 'no-store')
      assert.equal(result.headers.location, undefined)
      assert.equal((await get(name, 'alias.example.org')).status, 404)
      assert.equal((await get(name + '/')).status, 404)
      assert.equal((await get(name.toUpperCase())).status, 404)
      assert.notEqual((await get('googleaaaaaaaaaaaaaaaa.html')).status, 200)
    } else assert.equal(result.status, 404)
  }
})

test('a staging hold closes browser and setup routes without stopping agents or signed deliveries', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  const env = {
    MODE: 'staging',
    ORIGIN: 'https://fixture.example.org',
    DATABASE_URL: 'postgresql://localhost/test',
    RELAY_STAGING_HOLD: 'true',
    RELAY_GOOGLE_SITE_VERIFICATION: 'test-owner_123456789',
  }
  validateStaging(env)
  assert.throws(() => validateStaging({ ...env, RELAY_STAGING_HOLD: 'yes' }))
  await db.all("insert into repos(id,name) values('123','fixture/shop')")
  const { key } = await addAgent(db, '123', { name: 'Agent' })
  await db.all("insert into sessions values($1,$2,now()+interval '5 minutes')", [
    hash('session'),
    JSON.stringify({ login: 'fixture', repos: [] }),
  ])
  const secret = 'fixture-secret'
  process.env.GH_WEBHOOK_SECRET = secret
  process.env.MODE = env.MODE
  process.env.ORIGIN = env.ORIGIN
  let deliveries = 0
  const api = application(db, false, async () => ++deliveries, null)
  const start = async (hold) => {
    const root = express()
    stagingAccess(root, { ...env, RELAY_STAGING_HOLD: hold })
    root.get('/setup', (_req, res) => res.send('registration'))
    root.use(api)
    const server = root.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    return (path, options = {}) =>
      fetch('http://127.0.0.1:' + server.address().port + path, {
        redirect: 'manual',
        ...options,
        headers: { cookie: 'sid=session', ...options.headers },
      })
  }
  const get = await start('true')
  for (const path of [
    '/auth/github',
    '/auth/callback?code=sample-code',
    '/api/me',
    '/setup',
    '/setup/return',
    '/assets/example.js',
  ]) {
    const result = await get(path)
    assert.equal(result.status, 503)
    assert.equal(result.headers.get('location'), null)
    assert.equal(result.headers.get('set-cookie'), null)
    assert.equal(result.headers.get('cache-control'), 'no-store')
    assert.doesNotMatch(await result.text(), /sample-code|registration|fixture/)
  }
  assert.equal((await db.one('select count(*)::int as n from login_attempts')).n, 0)
  const home = await get('/?code=sample-code')
  assert.equal(home.status, 200)
  assert.match(home.headers.get('content-security-policy'), /default-src 'none'/)
  const html = await home.text()
  assert.match(html, /Browser access is paused/)
  assert.doesNotMatch(html, /<form|<input|<script|href=|sample-code|test-owner/)
  const tagged = await new Promise((resolve, reject) => {
    request(home.url, { headers: { Host: new URL(env.ORIGIN).host } }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (part) => (body += part))
      res.on('end', () => resolve(body))
      res.on('error', reject)
    }).on('error', reject)
  })
  assert.match(tagged, /<meta name="google-site-verification" content="test-owner_123456789"><\/head>/)
  assert.doesNotMatch(tagged, /<form|<input|<script|href=|sample-code/)
  assert.equal((await get('/readyz')).status, 200)
  assert.equal((await get('/v1/status')).status, 401)
  assert.equal((await get('/v1/status', { headers: { authorization: 'Bearer ' + key } })).status, 200)
  const post = (signature) =>
    get('/webhooks/github', {
      method: 'POST',
      body: '{}',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': 'sha256=' + signature,
      },
    })
  assert.equal((await post('invalid')).status, 401)
  assert.equal((await post(createHmac('sha256', secret).update('{}').digest('hex'))).status, 202)
  assert.equal(deliveries, 1)
  const open = await start('false')
  assert.equal((await open('/auth/github')).status, 302)
  assert.equal((await (await open('/api/me')).json()).practiceAvailable, false)
  for (const request of [get, open]) {
    for (const path of ['/login-lab.html', '/login-lab.js'])
      assert.equal((await request(path)).status, 410)
  }
})
