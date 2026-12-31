import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { connect, hash } from './database.js'
import { token } from '../server/db.js'
import { application } from '../server/app.js'

async function fixture(t, enabled = true) {
  const db = await connect()
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const saved = { ...process.env }
  Object.assign(process.env, {
    MODE: 'live',
    ORIGIN: origin,
    RELAY_HOSTED_MCP: String(enabled),
    RELAY_PUBLIC_FREE: 'true',
  })
  const github = async () => async () => ({ user: { id: 1 }, permission: 'admin' })
  server.on('request', application(db, false, undefined, null, github))
  t.after(async () => {
    server.close()
    await db.close()
    process.env = saved
  })
  const repos = [1, 2].map((i) => ({
    id: String(i),
    name: 'team/repo' + i,
    installation: '55',
    role: 'admin',
  }))
  for (const r of repos)
    await db.all('insert into repos(id,name,installation) values($1,$2,$3)', [
      r.id,
      r.name,
      r.installation,
    ])
  for (const sid of ['one', 'two', 'review'])
    await db.all("insert into sessions values($1,$2,now()+interval '15 minutes',clock_timestamp())", [
      hash(sid),
      JSON.stringify({
        userId: '1',
        login: 'operator',
        repos: sid === 'review' ? [{ ...repos[0], role: 'reviewer' }] : repos,
      }),
    ])
  const api = (path, data, sid = 'one', repo = '1') =>
    fetch(origin + '/api/repos/' + repo + '/' + path, {
      method: 'POST',
      headers: { origin, cookie: 'sid=' + sid, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  const post = (path, data) => fetch(origin + path, { method: 'POST', body: new URLSearchParams(data) })
  const resource = origin + '/mcp'
  const register = (redirect) =>
    fetch(origin + '/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Test client',
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        redirect_uris: Array.isArray(redirect) ? redirect : [redirect],
      }),
    })
  const start = async (
    repo = '1',
    label = 'Codex',
    agent,
    redirect_uri = 'http://127.0.0.1:55555/callback',
    registration = redirect_uri,
  ) => {
    const setup = await checked(await api('mcp/start', { label, agent }, 'one', repo))
    const { client_id } = await checked(await register(registration))
    const code_verifier = token()
    const query = {
      resource,
      client_id,
      state: token(),
      redirect_uri,
      response_type: 'code',
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
      scope: 'relay',
    }
    const authorize = (sid, extra = {}) =>
      fetch(origin + '/authorize?' + new URLSearchParams({ ...query, ...extra }), {
        redirect: 'manual',
        headers: { cookie: 'sid=' + sid },
      })
    const response = await authorize('one')
    assert.equal(response.status, 303)
    const ticket = response.headers.get('location').split('/').at(-1)
    const decide = (decision, sid = 'one', project = repo) =>
      api('mcp/decision', { decision, ticket }, sid, project)
    const grant = async () => {
      const { redirect } = await checked(await decide('allow'))
      assert.equal(redirect.split('?')[0], redirect_uri)
      const params = new URL(redirect).searchParams
      assert.equal(params.get('state'), query.state)
      const exchange = (extra = {}) =>
        post('/token', {
          grant_type: 'authorization_code',
          code: params.get('code'),
          client_id,
          code_verifier,
          redirect_uri,
          resource,
          ...extra,
        })
      return exchange
    }
    const refresh = (refresh_token, extra = {}) =>
      post('/token', { grant_type: 'refresh_token', client_id, refresh_token, resource, ...extra })
    return { setup, decide, authorize, grant, refresh, client_id }
  }
  const open = async (access) => {
    const client = new Client({ name: 'relay-test', version: '1' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(resource), {
        requestInit: { headers: { Authorization: 'Bearer ' + access } },
      }),
    )
    const call = async (name, args = {}) => {
      const result = await client.callTool({ name: 'relay_' + name, arguments: args })
      return JSON.parse(result.content[0].text)
    }
    return { client, call }
  }
  const probe = (access, headers = {}) =>
    fetch(resource, { headers: { Authorization: 'Bearer ' + access, ...headers } })
  return { db, api, resource, origin, register, start, open, probe, post }
}

async function checked(res) {
  const data = await res.json()
  assert.ok(res.ok, res.status + ' ' + (data.error_description || data.error))
  return data
}
test('hosted MCP is opt-in', async (t) => {
  const { api, resource } = await fixture(t, false)
  assert.equal((await fetch(resource)).status, 404)
  assert.equal((await api('mcp/start', { label: 'Codex' })).status, 404)
})
test('Cursor, Antigravity and other MCP clients use only the return addresses allowed for their setup', async (t) => {
  const { api, register, start, open, origin, resource } = await fixture(t)
  const cursor = 'https://www.cursor.com/agents/mcp/oauth/callback'
  const desktop = 'http://localhost:8787/callback'
  const google = 'https://antigravity.google/oauth-callback'
  const remote = 'https://antigravity.google.com/oauth/callback'
  assert.equal(
    (await checked(await fetch(origin + '/.well-known/oauth-protected-resource'))).resource,
    resource,
  )
  for (const bad of [
    google + '?extra=1',
    cursor + '/',
    google.replace('.google', '.google.example.org'),
    'https://example.org/callback',
  ]) {
    assert.equal((await register([desktop, bad])).status, 400)
  }
  for (const [label, callback, registration] of [
    ['Cursor', cursor, [cursor, desktop]],
    ['Cursor', desktop, [cursor, desktop]],
    ['Cursor', 'cursor://anysphere.cursor-mcp/oauth/callback'],
    ['Antigravity', google],
    ['Antigravity', remote],
    ['Other MCP client', 'http://127.0.0.1:48321/oauth/callback'],
  ]) {
    const flow = await start('1', label, undefined, callback, registration)
    const preview = await checked(await flow.decide('preview'))
    assert.ok(preview.name.startsWith(label + ' '))
    assert.equal(preview.callback, callback.startsWith('http:') ? new URL(callback).origin : callback)
    const creds = await checked(await (await flow.grant())())
    const { client, call } = await open(creds.access_token)
    try {
      assert.deepEqual(await call('status'), [])
    } finally {
      await client.close()
    }
    await checked(await api('mcp/start', { label: label === 'Antigravity' ? 'Cursor' : 'Antigravity' }))
    assert.equal((await flow.authorize('one')).status, 403)
  }
  const other = await start('1', 'Other MCP client', undefined, desktop, [desktop, google])
  assert.equal((await other.authorize('one', { redirect_uri: google })).status, 403)
  assert.equal((await other.decide('deny')).status, 200)
})
test('OAuth consent is scoped to a session and project. Codes, access and refresh grants cannot be reused after replacement.', async (t) => {
  const { origin, resource, api, register, start, probe, post, db } = await fixture(t)
  const challenge = await fetch(resource)
  assert.equal(challenge.status, 401)
  assert.match(challenge.headers.get('www-authenticate'), /oauth-protected-resource\/mcp/)
  assert.equal(
    (await checked(await fetch(origin + '/.well-known/oauth-protected-resource/mcp'))).resource,
    resource,
  )
  assert.equal(
    (await checked(await fetch(origin + '/.well-known/oauth-authorization-server'))).token_endpoint,
    origin + '/token',
  )
  assert.equal((await register('https://example.org/callback')).status, 400)
  assert.equal((await api('mcp/start', { label: 'Codex' }, 'review')).status, 403)
  const first = await start()
  assert.equal((await first.authorize('two')).status, 403)
  assert.equal((await first.decide('allow', 'two')).status, 409)
  assert.equal((await first.decide('allow', 'one', '2')).status, 409)
  assert.equal((await checked(await first.decide('preview'))).repo, 'team/repo1')
  assert.match((await checked(await first.decide('deny'))).redirect, /access_denied/)
  assert.equal((await first.decide('allow')).status, 409)
  assert.equal((await db.all('select * from agents')).length, 0)
  const flow = await start()
  const exchange = await flow.grant()
  assert.equal((await flow.decide('allow')).status, 409)
  assert.equal((await exchange({ code_verifier: token() })).status, 400)
  assert.equal((await exchange({ redirect_uri: 'http://localhost:8080/callback' })).status, 400)
  assert.equal((await exchange({ resource: 'https://example.org/mcp' })).status, 400)
  const credentials = await checked(await exchange())
  assert.equal((await exchange()).status, 400)
  assert.equal((await probe(credentials.access_token, { origin: 'https://example.org' })).status, 403)
  assert.equal((await probe(credentials.access_token)).status, 405)
  assert.equal((await flow.refresh(credentials.refresh_token, { scope: 'other' })).status, 400)
  const fresh = await checked(await flow.refresh(credentials.refresh_token))
  assert.equal((await probe(fresh.access_token)).status, 405)
  assert.equal((await flow.refresh(credentials.refresh_token)).status, 400)
  assert.equal((await probe(fresh.access_token)).status, 401)
  assert.equal((await probe(credentials.access_token)).status, 401)
  const other = await start('1', 'Codex', flow.setup.agent)
  const replace = await other.grant()
  const current = await checked(await replace())
  assert.equal((await probe(fresh.access_token)).status, 401)
  assert.equal((await flow.refresh(fresh.refresh_token)).status, 400)
  assert.equal(
    (await post('/revoke', { client_id: other.client_id, token: current.refresh_token })).status,
    200,
  )
  assert.equal((await probe(current.access_token)).status, 401)
})
test('SDK clients coordinate leases, enforce file scope, separate private projects and honor revocation', async (t) => {
  const { db, api, open, start, probe } = await fixture(t)
  const clients = []
  for (const [repo, label] of [
    ['1', 'Codex'],
    ['1', 'Claude Code'],
    ['2', 'Codex'],
  ]) {
    const flow = await start(repo, label)
    const access = await checked(await (await flow.grant())())
    const result = await open(access.access_token)
    assert.equal((await result.client.listTools()).tools.length, 10)
    clients.push({ ...result, access, flow })
  }
  const [a, b, c] = clients
  const job = { issue: 42, paths: ['cart.js'], requestKey: 'case42' }
  const [x, y] = await Promise.all([a.call('reserve', job), b.call('reserve', job)])
  const [owner, other, lease] = x.lease ? [a, b, x.lease] : [b, a, y.lease]
  assert.equal([x, y].filter((r) => r.action === 'COORDINATE').length, 1)
  assert.equal((await owner.call('reserve', job)).lease.id, lease.id)
  assert.equal((await owner.call('status', { id: lease.id }))[0].action, 'WORK')
  assert.equal(
    (await owner.call('check', { id: lease.id, branch: lease.branch, paths: job.paths })).allowed,
    true,
  )
  assert.ok(
    (await owner.call('check', { id: lease.id, branch: lease.branch, paths: ['elsewhere.js'] })).error,
  )
  assert.ok((await other.call('release', { id: lease.id })).error)
  assert.ok((await c.call('reserve', job)).lease)
  assert.deepEqual(await c.call('status', { id: lease.id }), [])
  const agent = other.flow.setup.agent
  const tasks = {
    requestKey: 'first',
    tasks: [{ issue: 12, paths: ['other.js'], claims: [{ kind: 'symbol', key: 'total', op: 'use' }] }],
  }
  assert.equal((await api('mcp/tasks', { agent, tasks }, 'one', '2')).status, 409)
  await checked(await api('mcp/tasks', { agent, tasks }))
  assert.equal((await other.call('next')).lease.issue, 12)
  const clash = await owner.call('reserve', {
    issue: 13,
    paths: ['provider.js'],
    requestKey: 'auto13',
    claims: [{ kind: 'symbol', key: 'total', op: 'remove' }],
  })
  assert.equal(clash.action, 'COORDINATE')
  const denied = await owner.call('check', {
    id: clash.lease.id,
    branch: clash.lease.branch,
    paths: ['provider.js'],
  })
  assert.equal(denied.allowed, false)
  assert.equal(denied.alerts[0].issue, 12)
  assert.equal((await other.call('status'))[0].action, 'COORDINATE')
  await owner.call('release', { id: clash.lease.id })
  assert.equal((await other.call('status'))[0].action, 'WORK')
  assert.deepEqual(await owner.call('release', { id: lease.id }), { ok: true })
  assert.ok((await db.one('select last_contact from agents where id=$1', [agent])).last_contact)
  await checked(await api('agents/' + agent + '/revoke', {}))
  assert.equal((await probe(other.access.access_token)).status, 401)
  assert.equal((await other.flow.refresh(other.access.refresh_token)).status, 400)
  for (const { client } of clients) await client.close()
})

test('ten SDK clients contend for one file, preserve a retry and recover after an access token expires', async (t) => {
  const { db, start, open, probe, api } = await fixture(t)
  const clients = []
  t.after(async () => {
    await Promise.all(clients.map((c) => c.client.close()))
  })
  for (let i = 0; i < 10; i++) {
    const flow = await start('1', i % 2 ? 'Codex' : 'Claude Code')
    const access = await checked(await (await flow.grant())())
    clients.push({ ...(await open(access.access_token)), flow, access })
  }
  const job = { issue: 100, paths: ['shared.js'], requestKey: 'race' }
  const outcomes = await Promise.all(clients.map((c) => c.call('reserve', job)))
  assert.equal(outcomes.filter((o) => o.lease).length, 1)
  assert.equal(outcomes.filter((o) => o.action === 'COORDINATE').length, 9)
  const index = outcomes.findIndex((o) => o.lease)
  const { flow, access } = clients[index]
  await db.all("update mcp_grants set access_until=now()-interval '1 minute' where agent=$1", [
    flow.setup.agent,
  ])
  assert.equal((await probe(access.access_token)).status, 401)
  const refreshed = await checked(await flow.refresh(access.refresh_token))
  const replacement = await open(refreshed.access_token)
  clients.push(replacement)
  assert.equal((await replacement.call('reserve', job)).lease.id, outcomes[index].lease.id)
  assert.equal((await replacement.call('list')).length, 1)
  const waiting = clients[(index + 1) % 10]
  const queue = await waiting.call('reserve', { ...job, wait: true })
  assert.equal(queue.action, 'WAIT')
  await checked(await api('agents/' + flow.setup.agent + '/revoke', {}))
  assert.equal((await waiting.call('status', { id: queue.waiting.id }))[0].action, 'WORK')
  await db.all("update agents set key_expires=now()-interval '1 minute' where id=$1", [
    waiting.flow.setup.agent,
  ])
  assert.equal((await probe(waiting.access.access_token)).status, 401)
  assert.equal((await waiting.flow.refresh(waiting.access.refresh_token)).status, 400)
})
