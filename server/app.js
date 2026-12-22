import express from 'express'
import { decide, resume, removeRule, instructions } from './conflicts.js'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { RequestStore } from './rate.js'
import { operations } from './operations.js'
import { z } from 'zod'
import { resolve } from 'node:path'
import { token, hash, fail, enqueue, lock, log } from './db.js'
import { addAgent, reserve, release, snapshot, revoke, duration, cancelWait, handoff } from './leases.js'
import { signature, signIn, register, ingest, appClient } from './github.js'
import { template, inspect } from './protection.js'
import { attest, engine, provider, setVerifier } from './core.js'
import { billingClient, accounts, checkout, billingWebhook, portal, refreshBilling } from './billing.js'
import { subscription, periodLimit, liveMode, setBudget } from './meter.js'

export function application(db, demo, receive = ingest, stripe = demo ? null : billingClient()) {
  const app = express()
  const env = process.env
  const origin = demo ? 'http://127.0.0.1:' + (env.PORT || 4310) : env.ORIGIN
  const cookie = { httpOnly: true, secure: !demo, sameSite: 'lax', path: '/' }
  if (env.PROXY_HOPS) app.set('trust proxy', Number(env.PROXY_HOPS))
  app.use(
    helmet({
      strictTransportSecurity: demo ? false : undefined,
      contentSecurityPolicy: {
        directives: {
          'upgrade-insecure-requests': demo ? null : [],
          'img-src': ["'self'", 'data:'],
          'frame-ancestors': ["'none'"],
        },
      },
    }),
  )
  operations(app, db, demo ? null : env.METRICS_TOKEN)
  if (stripe)
    app.post(
      '/webhooks/stripe',
      express.raw({ type: 'application/json', limit: '1mb', inflate: false }),
      async (req, res) => {
        await billingWebhook(db, stripe, req.body, req.get('stripe-signature'))
        res.sendStatus(200)
      },
    )
  if (!demo)
    app.post(
      '/webhooks/github',
      express.raw({ type: 'application/json', limit: '25mb', inflate: false }),
      async (req, res) => {
        if (
          !Buffer.isBuffer(req.body) ||
          !signature(req.body, req.get('x-hub-signature-256'), env.GH_WEBHOOK_SECRET)
        )
          fail(401, 'Invalid signature')
        const result = await db.tx((t) =>
          receive(t, req.get('x-github-event'), req.get('x-github-delivery'), JSON.parse(req.body)),
        )
        res.status(202).json({ result })
      },
    )
  app.use(
    ['/api', '/auth', '/v1'],
    rateLimit({
      windowMs: 60000,
      limit: 300,
      ...(!demo && { store: new RequestStore(db, 'api') }),
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests. Retry shortly.' },
    }),
  )
  app.use(express.json({ limit: '64kb' }), cookieParser())
  app.use(['/api', '/auth', '/v1'], (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (demo && !['localhost', '127.0.0.1', '[::1]'].includes(req.hostname)) fail(403, 'Loopback only')
    if (req.method !== 'GET') {
      const valid = demo
        ? /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(req.get('origin') || '')
        : req.get('origin') === origin
      if ((req.get('origin') && !valid) || !req.is('application/json'))
        fail(403, 'Send same-origin JSON')
      if (!req.body || typeof req.body !== 'object') fail(400, 'Expected JSON object')
    }
    next()
  })
  app.get('/auth/github', (req, res) => {
    if (demo) return res.redirect('/')
    const state = token()
    res.cookie('state', state, { ...cookie, maxAge: 600000 })
    res.redirect(
      'https://github.com/login/oauth/authorize?' +
        new URLSearchParams({
          client_id: env.GH_CLIENT_ID,
          redirect_uri: origin + '/auth/callback',
          state,
        }),
    )
  })
  app.get('/auth/callback', async (req, res) => {
    if (
      demo ||
      !req.query.state ||
      req.query.state !== req.cookies.state ||
      typeof req.query.code !== 'string'
    )
      fail(403, 'Invalid sign-in state')
    res.clearCookie('state', cookie)
    const user = await signIn(req.query.code)
    if (env.PRACTICE_BRANCH && env.RELAY_REPO_ID && env.RELAY_OWNER_ID) {
      user.practice = env.PRACTICE_BRANCH
      user.hosted = true
      const r = user.repos.find((x) => x.id === env.RELAY_REPO_ID)
      if (r)
        await db.tx(async (t) => {
          await register(t, r)
          await enqueue(t, r.id)
        })
    }
    const sid = token()
    await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
      hash(sid),
      JSON.stringify(user),
    ])
    res.cookie('sid', sid, { ...cookie, maxAge: 900000 }).redirect('/')
  })
  app.use('/api', async (req, res, next) => {
    req.sessionId = hash(req.cookies.sid || '')
    const profile = demo
      ? { login: 'Alex Morgan', repos: [{ name: 'acme / storefront', id: 'demo' }] }
      : (await db.one('select profile from sessions where id=$1 and expires>now()', [req.sessionId]))
          ?.profile
    if (!profile) fail(401, 'Sign in to continue')
    req.user = profile
    next()
  })
  app.get('/api/me', async (req, res) => {
    const ids = req.user.repos.map((r) => r.id)
    const active = await db.all(
      'select id,team_reviews,installation from repos where id=any($1::text[]) and not disabled',
      [ids],
    )
    const repos = req.user.repos.filter(
      (r) =>
        r.role !== 'reviewer' ||
        active.some((a) => a.id === r.id && a.installation === r.installation && a.team_reviews),
    )
    const connected = repos
      .filter((r) => active.some((a) => a.id === r.id && a.installation === (r.installation ?? null)))
      .map((r) => r.id)
    res.json({
      ...req.user,
      repos,
      connected,
      demo,
      billing:
        stripe && !req.user.practice
          ? { limit: periodLimit(), live: liveMode(), accounts: await accounts(db, req.user) }
          : null,
      provider: demo || req.user.practice ? null : provider(),
      install: demo ? null : 'https://github.com/apps/' + env.GH_APP_SLUG + '/installations/new',
    })
  })
  app.get('/api/adapter', (req, res) => res.download(resolve('bin/relay.js'), 'relay.js'))
  const paymentLimit =
    stripe &&
    rateLimit({
      windowMs: 60000,
      limit: 12,
      store: new RequestStore(db, 'billing'),
      keyGenerator: (req) => String(req.user.userId),
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many billing requests. Retry in a minute.' },
    })
  if (stripe)
    app.post('/api/billing/:id/portal', paymentLimit, async (req, res) => {
      res.json(await portal(db, stripe, req.params.id, req.user))
    })
  app.post('/api/logout', async (req, res) => {
    await db.all('delete from sessions where id=$1', [hash(req.cookies.sid || '')])
    res.clearCookie('sid', cookie).json({ ok: true })
  })
  app.use('/api/repos/:repo', async (req, res, next) => {
    req.repo = req.user.repos.find((r) => r.id === req.params.repo)
    if (!req.repo) fail(403, 'Repository administration permission required')
    // Revalidate the session once the workspace is locked. A concurrent removal
    // can invalidate an earlier permission check, even on the same installation.
    req.workspace = (fn) =>
      db.tx(async (t) => {
        if (!demo) {
          const mode = req.method === 'GET' ? 'share' : 'update'
          const row = await t.one(
            `select installation,team_reviews from repos where id=$1 and not disabled for ${mode}`,
            [req.repo.id],
          )
          if (
            !row ||
            row.installation !== req.repo.installation ||
            (req.repo.role === 'reviewer' && !row.team_reviews) ||
            !(await t.one('select 1 from sessions where id=$1 and expires>now()', [req.sessionId]))
          )
            fail(403, 'Repository access changed. Sign in again.')
        }
        return fn(t)
      })
    // Reviewers get a narrow inbox. Never fall through to administration routes.
    if (req.repo.role === 'reviewer') {
      const { id, installation } = req.repo
      const repo = await db.one(
        'select id,name,verifier,mixed from repos where id=$1 and installation=$2 and team_reviews and not disabled',
        [id, installation],
      )
      if (!repo || !req.user.userId || req.user.practice) fail(403, 'Team review is unavailable.')
      if (req.path === '/' && req.method === 'GET') {
        const pulls = await req.workspace((t) =>
          t.all(
            'select num,sha,title,issue,status,detail from pulls where repo=$1 order by updated desc',
            [id],
          ),
        )
        return res.json({ repo: { ...repo, verifier: engine(repo) }, pulls, reviewOnly: true })
      }
      const match = /^\/reviews\/(\d+)\/confirm$/.exec(req.path)
      if (match && req.method === 'POST') {
        await req.workspace((t) =>
          attest(t, id, match[1], req.body, req.user.login, {
            reviewer: true,
            installation,
            userId: req.user.userId,
          }),
        )
        return res.json({ ok: true })
      }
      fail(403, 'Only a repository administrator can perform this action.')
    }
    if (req.path === '/connect' && req.method === 'POST' && !demo) {
      await db.tx(async (t) => {
        const record = await register(t, req.repo, req.sessionId)
        if (req.user.practice) return enqueue(t, record.id)
        if (record.verifier) fail(409, 'Already connected. Refresh your repositories.')
        await setVerifier(t, record.id, req.body, req.user.login)
      })
      return res.json({ ok: true })
    }
    if (
      !(await db.one(
        'select id from repos where id=$1 and not disabled and installation is not distinct from $2',
        [req.repo.id, req.repo.installation ?? null],
      ))
    )
      fail(404, 'Connect this repository first')
    next()
  })
  app.get('/api/repos/:repo', async (req, res) => {
    const data = await req.workspace(async (t) => {
      const view = await snapshot(t, req.repo.id)
      if (stripe && !req.user.practice) view.plan = await subscription(t, view.repo, req.user.userId)
      return view
    })
    data.repo.verifier = req.user.practice ? 'lesson' : engine(data.repo)
    res.json(data)
  })
  if (stripe) {
    app.post('/api/repos/:repo/checkout', paymentLimit, async (req, res) => {
      res.json(await checkout(db, stripe, req.repo, req.user))
    })
    app.post('/api/repos/:repo/billing/refresh', paymentLimit, async (req, res) => {
      await refreshBilling(db, stripe, req.repo, req.user)
      res.json({ ok: true })
    })
  }
  app.post('/api/repos/:repo/budget', async (req, res) => {
    if (demo || req.user.practice) fail(409, 'Budgets require a live repository.')
    await req.workspace((t) => setBudget(t, req.repo.id, req.body, req.user.login))
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/verifier', async (req, res) => {
    if (demo || req.user.practice) fail(409, 'Choose a policy on a live repository.')
    await req.workspace((t) => setVerifier(t, req.repo.id, req.body, req.user.login))
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/team', async (req, res) => {
    if (demo || req.user.practice) fail(409, 'Team review requires a live repository.')
    const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body)
    const { id } = req.repo
    await req.workspace(async (t) => {
      const repo = await lock(t, id)
      if (repo.team_reviews === enabled) return
      await t.all('update repos set team_reviews=$2 where id=$1', [id, enabled])
      await t.all('delete from attestations where repo=$1', [id])
      await log(
        t,
        id,
        'policy',
        req.user.login + (enabled ? ' enabled' : ' disabled') + ' review access for GitHub writers',
      )
      await enqueue(t, id, 'sync', { force: true })
    })
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/reviews/:num/confirm', async (req, res) => {
    if (demo || req.user.practice) fail(409, 'Manual confirmation requires a live repository.')
    await req.workspace((t) =>
      attest(t, req.repo.id, req.params.num, req.body, req.user.login, { userId: req.user.userId }),
    )
    res.json({ ok: true })
  })
  app.get('/api/repos/:repo/ruleset', async (req, res) => {
    if (demo) fail(409, 'Connect GitHub first')
    res.attachment('relay-ruleset.json').json(template(env.GH_APP_ID))
  })
  app.get('/api/repos/:repo/protection', async (req, res) => {
    if (demo) fail(409, 'Connect GitHub first')
    const r = await req.workspace((t) =>
      t.one('select * from repos where id=$1 and not disabled', [req.repo.id]),
    )
    const call = await appClient(r)
    try {
      const rules = await call('/rules/branches/' + encodeURIComponent(r.branch) + '?per_page=100')
      res.json(inspect(rules, env.GH_APP_ID))
    } catch {
      fail(409, 'Cannot inspect active rules. Check permissions and plan eligibility on GitHub.')
    }
  })
  app.post('/api/repos/:repo/agents', async (req, res) =>
    res.json(await req.workspace((t) => addAgent(t, req.repo.id, req.body))),
  )
  app.post('/api/repos/:repo/agents/:id/revoke', async (req, res) => {
    await req.workspace((t) => revoke(t, req.repo.id, req.params.id))
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/settings', async (req, res) => {
    const input = z.object({ ttl: duration, paused: z.boolean() }).parse(req.body)
    await req.workspace(async (t) => {
      await t.all('update repos set ttl=$1,paused=$2 where id=$3', [
        input.ttl,
        input.paused,
        req.repo.id,
      ])
      await log(t, req.repo.id, 'settings', 'Lease policy updated by ' + req.user.login)
      if (!input.paused) await handoff(t, req.repo.id)
    })
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/sync', async (req, res) => {
    if (demo) fail(409, 'GitHub checks are disabled in demo mode')
    await req.workspace(async (t) => {
      await lock(t, req.repo.id)
      await enqueue(t, req.repo.id, 'sync', { force: true })
    })
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/decisions', async (req, res) => {
    await req.workspace((t) => decide(t, req.repo.id, req.body, req.user.login))
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/resume/:num', async (req, res) => {
    await req.workspace((t) => resume(t, req.repo.id, req.params.num, req.user.login))
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/rules/:id/remove', async (req, res) => {
    await req.workspace((t) => removeRule(t, req.repo.id, req.params.id, req.user.login))
    res.json({ ok: true })
  })
  app.use('/v1', async (req, res, next) => {
    const a = await db.one(
      `select a.id,a.repo, (a.last_contact is null or a.last_contact<now()-interval '30 seconds') refresh
       from agents a join repos r on r.id=a.repo where secret=$1 and not revoked and not disabled`,
      [hash((req.get('Authorization') || '').replace(/^Bearer /, ''))],
    )
    if (!a) fail(401, 'Invalid agent key')
    if (a.refresh)
      await db.all(
        "update agents set last_contact=now() where id=$1 and not revoked and (last_contact is null or last_contact<now()-interval '30 seconds')",
        [a.id],
      )
    req.owner = a.id
    req.repo = { id: a.repo }
    req.workspace = db.tx
    next()
  })
  app.get('/v1/leases', async (req, res) =>
    res.json(
      await db.all(
        'select * from leases where agent=$1 and released is null and expires>clock_timestamp()',
        [req.owner],
      ),
    ),
  )
  app.get('/v1/status', async (req, res) => res.json(await instructions(db, req.owner)))
  for (const path of ['/api/repos/:repo/leases', '/v1/leases']) {
    app.post([path, path + '/:id/renew'], async (req, res) => {
      const result = await req.workspace((t) =>
        reserve(t, req.repo.id, req.body, req.owner, req.params.id),
      )
      res.status(result.error ? 409 : result.waiting ? 202 : 200).json(result)
    })
    app.post(path + '/:id/cancel', async (req, res) => {
      await req.workspace((t) => cancelWait(t, req.repo.id, req.params.id, req.owner))
      res.json({ ok: true })
    })
    app.post(path + '/:id/release', async (req, res) => {
      await req.workspace((t) => release(t, req.repo.id, req.params.id, req.owner))
      res.json({ ok: true })
    })
  }
  app.use(['/api', '/auth', '/v1', '/webhooks'], (req, res) =>
    res.status(404).json({ error: 'Unknown endpoint' }),
  )
  app.use(express.static(resolve('dist')))
  app.get('/{*splat}', (req, res) => res.sendFile(resolve('dist/index.html')))
  app.use((err, req, res, next) => {
    if (err instanceof z.ZodError)
      return res
        .status(400)
        .json({ error: err.issues.map((i) => i.path.join('.') + ' ' + i.message).join(', ') })
    if (err.code === '23505')
      return res.status(409).json({ error: 'That name or request already exists.' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' })
    if (err.status && err.status < 500)
      return res.status(err.status).json({ error: err.message, ...err.extra })
    console.error('Request failed', res.get('X-Request-Id'), err.code || err.http || err.name)
    res.status(500).json({ error: 'Request failed. Check the service configuration and try again.' })
  })
  return app
}
