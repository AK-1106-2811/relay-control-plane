import { randomUUID } from 'node:crypto'
import { mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js'
import {
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidRequestError,
} from '@modelcontextprotocol/sdk/server/auth/errors.js'
import { z } from 'zod'
import { fail, hash, log, token } from './db.js'
import { validateTasks } from './leases.js'

const label = z.enum(['Codex', 'Claude Code', 'Cursor', 'Antigravity', 'Other MCP client'])
// Only the documented vendor endpoints are allowed to leave this computer.
// Do not trust a client-supplied name, domain suffix or arbitrary HTTPS URL.
const vendor = new Map([
  ['https://www.cursor.com/agents/mcp/oauth/callback', 'Cursor'],
  ['cursor://anysphere.cursor-mcp/oauth/callback', 'Cursor'],
  ['https://antigravity.google/oauth-callback', 'Antigravity'],
  ['https://antigravity.google.com/oauth/callback', 'Antigravity'],
])
const ticket = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const local = (address) => {
  const u = URL.parse(address)
  return (
    u &&
    u.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) &&
    !u.username &&
    !u.password &&
    !u.hash &&
    !u.search &&
    u.href === address &&
    /^\/(?:oauth\/)?callback(?:\/[a-zA-Z0-9_-]+)?\/?$/.test(u.pathname)
  )
}
const invalid = () => {
  throw new InvalidGrantError('Access unavailable. Start again in RELAY.')
}

export function installAuthorization(app, db, origin) {
  const resource = new URL('/mcp', origin)
  const audience = resource.href
  const validRequest = (url, scopes) =>
    (!url || url.href === audience) &&
    (!scopes || scopes.every((s) => ['relay', 'offline_access'].includes(s)))

  // One pending setup per dashboard session. The terminal command contains no
  // capability. Only this session can review and approve the return address.
  app.post('/api/repos/:repo/mcp/start', async (req, res) => {
    const data = z.object({ label, agent: z.uuid().optional() }).strict().parse(req.body)
    const result = await req.workspace(async (t) => {
      const current =
        data.agent &&
        (await t.one(
          'select key_version from agents where id=$1 and repo=$2 and mcp_client=$3 and not revoked',
          [data.agent, req.repo.id, data.label],
        ))
      if (data.agent && !current) fail(404, 'Select an existing MCP agent.')
      const agent = data.agent || randomUUID()
      const row = await t.one(
        `insert into mcp_setups(sid,repo,agent,label,version,expires)
       values($1,$2,$3,$4,$5,least(clock_timestamp()+interval '10 minutes',(select expires from sessions where id=$1)))
       on conflict(sid) do update set repo=excluded.repo,agent=excluded.agent,label=excluded.label,
       version=excluded.version,expires=excluded.expires,request=null,request_hash=null returning expires`,
        [req.sessionId, req.repo.id, agent, data.label, current?.key_version ?? null],
      )
      return { agent, label: data.label, expires: row.expires, url: audience }
    })
    res.json(result)
  })
  app.post('/api/repos/:repo/mcp/cancel', async (req, res) => {
    const agent = z.uuid().parse(req.body.agent)
    await req.workspace((t) =>
      t.all('delete from mcp_setups where sid=$1 and repo=$2 and agent=$3', [
        req.sessionId,
        req.repo.id,
        agent,
      ]),
    )
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/mcp/tasks', async (req, res) => {
    const id = z.uuid().parse(req.body.agent)
    const tasks = req.body.tasks === null ? null : JSON.stringify(validateTasks(req.body.tasks))
    await req.workspace(async (t) => {
      const row = await t.one(
        `update mcp_grants g set tasks=$3 from agents a
       where a.id=g.agent and a.repo=$1 and a.id=$2 and not a.revoked and a.key_version=g.version
       and a.key_expires>clock_timestamp() and g.access_hash is not null returning a.name`,
        [req.repo.id, id, tasks],
      )
      if (!row) fail(409, 'Connect the agent first.')
      await log(
        t,
        req.repo.id,
        'agent',
        req.user.login + ' ' + (tasks ? 'updated' : 'cleared') + ' approved tasks for ' + row.name,
      )
    })
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/mcp/decision', async (req, res) => {
    const data = z
      .object({ ticket, decision: z.enum(['preview', 'allow', 'deny']) })
      .strict()
      .parse(req.body)
    const out = await req.workspace(async (t) => {
      const setup = await t.one(
        `select * from mcp_setups where sid=$1 and repo=$2 and request_hash=$3
        and expires>clock_timestamp() for update`,
        [req.sessionId, req.repo.id, hash(data.ticket)],
      )
      if (!setup) fail(409, 'Connection request expired or replaced. Return to Agents and start again.')
      const { agent, label, version, request } = setup
      const { client, redirectUri, codeChallenge, state } = request
      const target = new URL(redirectUri)
      const name = label + ' ' + agent.slice(0, 8)
      if (data.decision === 'preview')
        return {
          name,
          repo: req.repo.name,
          callback: vendor.has(redirectUri) ? redirectUri : target.origin,
          reconnect: !!version,
        }
      await t.all('delete from mcp_setups where sid=$1', [req.sessionId])
      target.searchParams.set('state', state)
      if (data.decision === 'deny') {
        target.searchParams.set('error', 'access_denied')
        return { redirect: target.href }
      }
      if (version) {
        const updated = await t.one(
          `update agents set key_version=key_version+1,last_contact=null,
          key_expires=clock_timestamp()+interval '30 days' where id=$1 and repo=$2 and key_version=$3
          and mcp_client=$4 and not revoked returning id`,
          [agent, req.repo.id, version, label],
        )
        if (!updated) fail(409, 'Agent access changed. Restart setup.')
        await t.all('delete from mcp_grants where agent=$1', [agent])
      } else {
        await t.all(
          `insert into agents(id,repo,name,mcp_client,key_expires)
          values($1,$2,$3,$4,clock_timestamp()+interval '30 days')`,
          [agent, req.repo.id, name, label],
        )
      }
      const code = token()
      await t.all(
        `insert into mcp_grants(agent,client,version,audience,code_hash,challenge,callback,code_until)
        values($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '90 seconds')`,
        [agent, client, (version || 0) + 1, audience, hash(code), codeChallenge, redirectUri],
      )
      await t.all("update mcp_clients set expires=clock_timestamp()+interval '31 days' where id=$1", [
        client,
      ])
      await log(t, req.repo.id, 'agent', req.user.login + ' approved ' + name + ' for 30 days via MCP.')
      target.searchParams.set('code', code)
      return { redirect: target.href }
    })
    res.json(out)
  })

  async function exchange(client, secret, redirect, refresh) {
    const access = token(),
      next = token()
    const match = refresh
      ? 'g.refresh_hash=$1'
      : 'g.code_hash=$1 and g.code_until>clock_timestamp() and g.callback=$4'
    const params = [hash(secret), client.client_id, audience]
    if (!refresh) params.push(redirect)
    const offset = params.length
    const grant = await db.tx(async (t) => {
      const row = await t.one(
        `update mcp_grants g set code_hash=null,challenge=null,callback=null,code_until=null,
     access_hash=$${offset + 1},refresh_hash=$${offset + 2},access_until=clock_timestamp()+interval '15 minutes'
     from agents a join repos r on r.id=a.repo
     where g.agent=a.id and not r.disabled and not a.revoked and a.key_version=g.version
     and a.key_expires>clock_timestamp() and g.client=$2 and g.audience=$3 and ${match}
     returning g.agent`,
        [...params, hash(access), hash(next)],
      )
      if (refresh) {
        if (row)
          await t.all('insert into mcp_used_tokens(digest,agent) values($1,$2)', [params[0], row.agent])
        // A consumed refresh token appearing again may indicate theft. Commit
        // revocation before reporting invalid_grant. Reconnect starts a new family.
        else
          await t.all(
            `delete from mcp_grants g using mcp_used_tokens used
        where used.digest=$1 and used.agent=g.agent and g.client=$2 and g.audience=$3`,
            params,
          )
      }
      return row
    })
    if (!grant) invalid()
    return {
      access_token: access,
      refresh_token: next,
      token_type: 'Bearer',
      expires_in: 900,
      scope: 'relay',
    }
  }
  const provider = {
    clientsStore: {
      async registerClient(info) {
        if (
          info.token_endpoint_auth_method !== 'none' ||
          !info.redirect_uris.length ||
          info.redirect_uris.length > 5 ||
          !info.redirect_uris.every((uri) => local(uri) || vendor.has(uri))
        )
          throw new InvalidClientMetadataError('Use a public client with a supported return address.')
        await db.all(`insert into mcp_clients values($1,$2,clock_timestamp()+interval '1 hour')`, [
          info.client_id,
          JSON.stringify(info.redirect_uris),
        ])
        return { ...info, client_secret_expires_at: undefined }
      },
      async getClient(id) {
        const row = await db.one(
          'select redirects from mcp_clients where id=$1 and expires>clock_timestamp()',
          [id],
        )
        if (row)
          return { client_id: id, redirect_uris: row.redirects, token_endpoint_auth_method: 'none' }
      },
    },
    async authorize(client, p, res) {
      const requiredLabel = vendor.get(p.redirectUri)
      if (
        !validRequest(p.resource, p.scopes) ||
        (!requiredLabel && !(local(p.redirectUri) && new URL(p.redirectUri).port)) ||
        !ticket.safeParse(p.codeChallenge).success ||
        !p.state ||
        p.state.length > 1024
      )
        throw new InvalidRequestError('Expected a supported return address, state and S256 proof.')
      const nonce = token()
      const row = await db.one(
        `update mcp_setups set request_hash=$2,request=$3
       where sid=$1 and expires>clock_timestamp()
       and (label=$4 or ($4::text is null and label<>'Antigravity')) returning repo`,
        [
          hash(res.req.cookies.sid || ''),
          hash(nonce),
          JSON.stringify({
            client: client.client_id,
            state: p.state,
            redirectUri: p.redirectUri,
            codeChallenge: p.codeChallenge,
          }),
          requiredLabel ?? null,
        ],
      )
      if (!row)
        return res
          .status(403)
          .type('text')
          .send(
            'Select the matching app under Agents in RELAY in this browser, then retry login. Check that your session is still active.',
          )
      res.redirect(303, '/#mcp/' + encodeURIComponent(row.repo) + '/' + nonce)
    },
    async challengeForAuthorizationCode(client, code) {
      const row = await db.one(
        'select challenge from mcp_grants where code_hash=$1 and client=$2 and code_until>clock_timestamp()',
        [hash(code), client.client_id],
      )
      if (!row) invalid()
      return row.challenge
    },
    exchangeAuthorizationCode(client, code, _, redirect, resource) {
      if (!redirect || !validRequest(resource)) invalid()
      return exchange(client, code, redirect, false)
    },
    exchangeRefreshToken(client, refresh, scopes, resource) {
      if (!validRequest(resource, scopes)) invalid()
      return exchange(client, refresh, null, true)
    },
    async revokeToken(client, { token }) {
      await db.all('delete from mcp_grants where client=$1 and (refresh_hash=$2 or access_hash=$2)', [
        client.client_id,
        hash(token),
      ])
    },
  }
  // Some clients start discovery at the origin instead of the resource path.
  app.get('/.well-known/oauth-protected-resource', (_req, res) =>
    res.json({
      resource: audience,
      authorization_servers: [new URL(origin).href],
      scopes_supported: ['relay'],
      resource_name: 'RELAY',
    }),
  )
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(origin),
      resourceServerUrl: resource,
      scopesSupported: ['relay'],
      resourceName: 'RELAY',
    }),
  )
}
