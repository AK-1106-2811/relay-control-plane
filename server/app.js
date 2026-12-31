import { publish } from './intents.js'
import { reportComparison } from './comparisons.js'
import { hostedMcp } from './hosted-mcp.js'
import express from 'express'
import { runRoutes, runs, freezeRuns } from './runs.js'
import { runtime } from './drafts.js'
import { decide, resume, removeRule, instructions, acknowledge, checkWork } from './conflicts.js'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { RequestStore } from './rate.js'
import { operations } from './operations.js'
import { activity, exportActivity } from './activity.js'
import { installationRequests } from './github-limits.js'
import { permissionGate } from './free.js'
import { z } from 'zod'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { ownershipTag } from './config.js'
import { hash, fail, enqueue, lock, log } from './db.js'
import { signInRoutes } from './sessions.js'
import {
  addAgent,
  rotateKey,
  reserve,
  reserveNext,
  release,
  snapshot,
  revoke,
  duration,
  cancelWait,
  handoff,
} from './leases.js'
import { signature, revokeSessions, register, ingest, appClient, isStagingReviewer } from './github.js'
import { template, inspectBranch } from './protection.js'
import { attest, engine, provider, setVerifier, withdrawRequest } from './core.js'
import { billingClient, accounts, checkout, billingWebhook, portal, refreshBilling } from './billing.js'
import { subscription, periodLimit, liveMode, setBudget } from './meter.js'

export function application(
  db,
  demo,
  receive = ingest,
  stripe = demo ? null : billingClient(),
  client = appClient,
  runModel,
) {
  const app = express()
  const env = process.env
  const publicFree = !demo && env.MODE === 'live' && env.RELAY_PUBLIC_FREE === 'true'
  const mcp = !demo && env.MODE === 'live' && !env.PRACTICE_BRANCH && env.RELAY_HOSTED_MCP === 'true'
  const checkPermission = publicFree && permissionGate(db, client)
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
  const protectedPaths = ['/api', '/auth', '/v1', '/login-lab.html', '/login-lab.js']
  app.use(
    protectedPaths,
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
  app.use(protectedPaths, (req, res, next) => {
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
  signInRoutes(app, db, demo, origin, cookie)
  async function requireSession(req, res, next) {
    req.sessionId = hash(req.cookies.sid || '')
    const profile = demo
      ? { login: 'Alex Morgan', repos: [{ name: 'acme / storefront', id: 'demo' }] }
      : (await db.one('select profile from sessions where id=$1 and expires>now()', [req.sessionId]))
          ?.profile
    if (!profile && req.path === '/login-lab.html')
      return res
        .status(401)
        .type('html')
        .send(
          '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relay practice</title><main style="font:1rem/1.6 system-ui;max-width:32rem;margin:10vh auto;padding:16px"><h1>Relay practice</h1><p>Sign in to Relay, then open the login exercise from Conflicts.</p><a href="/">Return to Relay</a></main></html>',
        )
    if (!profile) fail(401, 'Sign in to continue', publicFree ? { publicFree: true } : {})
    // Recheck the configured invitation for sessions that survive a redeploy.
    if (
      !demo &&
      (profile.stagingReviewer ||
        (env.MODE === 'staging' && env.RELAY_OWNER_ID && profile.userId !== env.RELAY_OWNER_ID))
    ) {
      if (
        !profile.stagingReviewer ||
        !isStagingReviewer(profile.userId) ||
        profile.repos.length !== 1 ||
        profile.repos[0].id !== env.RELAY_REPO_ID ||
        profile.repos[0].role !== 'reviewer'
      )
        fail(403, 'Review access changed. Sign in again.')
      if (req.path !== '/me' && req.path !== '/logout' && !req.path.startsWith('/repos/'))
        fail(403, 'Reviewers can only use the review inbox.')
    }
    req.user = profile
    next()
  }
  app.use('/api', requireSession)
  // Compare in PostgreSQL to retain sub-millisecond ordering. A sign-in begun
  // before a fresh access grant must not expose a review inbox after the grant.
  const reviewAccess = `team_reviews and (review_enabled_at is null or
    review_enabled_at < (select login_started from sessions where id=$2))`
  app.get('/api/me', async (req, res) => {
    const ids = req.user.repos.map((r) => r.id)
    const active = await db.all(
      `select id,${reviewAccess} as team_reviews,installation from repos where id=any($1::text[]) and not disabled`,
      [ids, req.sessionId],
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
      ...(mcp && { hostedMcp: true }),
      demo,
      publicFree,
      practiceAvailable: demo || (!publicFree && env.MODE !== 'staging'),
      billing:
        stripe && !req.user.practice
          ? { limit: periodLimit(), live: liveMode(), accounts: await accounts(db, req.user) }
          : null,
      provider: demo || req.user.practice ? null : provider(),
      install:
        demo || req.user.stagingReviewer
          ? null
          : 'https://github.com/apps/' + env.GH_APP_SLUG + '/installations/new',
    })
  })
  app.get('/api/compare', (req, res) => res.download(resolve('bin/compare.js'), 'relay-compare.mjs'))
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
    const { everywhere } = z.object({ everywhere: z.boolean().optional() }).strict().parse(req.body)
    if (everywhere) {
      if (demo || !req.user.userId) fail(403, 'A GitHub account is required.')
      await db.tx((t) => revokeSessions(t, req.user.userId))
    } else await db.all('delete from sessions where id=$1', [req.sessionId])
    res.clearCookie('sid', cookie).json({ ok: true })
  })
  app.use('/api/repos/:repo', async (req, res, next) => {
    req.repo = req.user.repos.find((r) => r.id === req.params.repo)
    if (!req.repo) fail(403, 'Repository administration permission required')
    // Revalidate the session once the workspace is locked. A concurrent removal
    // can invalidate an earlier permission check, even on the same installation.
    req.workspace = (fn, readOnly = false) =>
      db.tx(async (t) => {
        if (!demo) {
          const mode = readOnly || req.method === 'GET' ? 'share' : 'update'
          const row = await t.one(
            `select installation,${reviewAccess} as team_reviews from repos where id=$1 and not disabled for ${mode}`,
            [req.repo.id, req.sessionId],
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
        'select id,name,verifier,mixed,ready_only,independent_review from repos where id=$1 and installation=$2 and team_reviews and not disabled',
        [id, installation],
      )
      if (!repo || !req.user.userId || req.user.practice) fail(403, 'Team review is unavailable.')
      if (req.path === '/' && req.method === 'GET') {
        if (checkPermission) await checkPermission(req)
        const pulls = await req.workspace((t) =>
          t.all(
            'select num,sha,title,issue,status,detail from pulls where repo=$1 order by updated desc',
            [id],
          ),
        )
        return res.json({ repo: { ...repo, verifier: engine(repo) }, pulls, reviewOnly: true })
      }
      const match = /^\/reviews\/(\d+)\/(confirm|request-changes|withdraw)$/.exec(req.path)
      if (match && req.method === 'POST') {
        if (checkPermission) await checkPermission(req)
        const decideReview = match[2] === 'withdraw' ? withdrawRequest : attest
        await req.workspace((t) =>
          decideReview(t, id, match[1], req.body, req.user.login, {
            reviewer: true,
            requestChanges: match[2] === 'request-changes',
            installation,
            userId: req.user.userId,
          }),
        )
        return res.json({ ok: true })
      }
      fail(403, 'Only a repository administrator can perform this action.')
    }
    if (checkPermission) await checkPermission(req)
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
      const view = await snapshot(t, req.repo.id, req.query.activity === 'latest')
      if (!req.user.practice && !publicFree) {
        view.runProvider = runtime(req.repo.id, demo)?.label
        view.runs = await runs(t, req.repo.id)
      }
      if (stripe && !req.user.practice) view.plan = await subscription(t, view.repo, req.user.userId)
      return view
    })
    data.repo.verifier = req.user.practice ? 'lesson' : engine(data.repo)
    res.json(data)
  })
  app.post('/api/repos/:repo/activity', async (req, res) =>
    res.json(await req.workspace((t) => activity(t, req.repo.id, req.body), true)),
  )
  app.post('/api/repos/:repo/activity/export', exportActivity)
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
    const { enabled, independent } = z
      .object({ enabled: z.boolean(), independent: z.boolean().optional() })
      .strict()
      .parse(req.body)
    const { id } = req.repo
    await req.workspace(async (t) => {
      const repo = await lock(t, id)
      const requireIndependent = independent ?? repo.independent_review
      if (repo.team_reviews === enabled && repo.independent_review === requireIndependent) return
      await t.all(
        `update repos set team_reviews=$2,independent_review=$3,
        review_enabled_at=case when $2 and not team_reviews then clock_timestamp() else review_enabled_at end
        where id=$1`,
        [id, enabled, requireIndependent],
      )
      await t.all('delete from attestations where repo=$1', [id])
      await log(
        t,
        id,
        'policy',
        req.user.login +
          (enabled ? ' enabled' : ' disabled') +
          ' review access for GitHub writers and ' +
          (requireIndependent ? 'required' : 'did not require') +
          ' independent review for reserved work',
      )
      await enqueue(t, id, 'sync', { force: true })
    })
    res.json({ ok: true })
  })
  for (const action of ['confirm', 'request-changes', 'withdraw']) {
    app.post('/api/repos/:repo/reviews/:num/' + action, async (req, res) => {
      if (demo || req.user.practice) fail(409, 'Manual review requires a live repository.')
      const decideReview = action === 'withdraw' ? withdrawRequest : attest
      await req.workspace((t) =>
        decideReview(t, req.repo.id, req.params.num, req.body, req.user.login, {
          userId: req.user.userId,
          requestChanges: action === 'request-changes',
        }),
      )
      res.json({ ok: true })
    })
  }
  app.get('/api/repos/:repo/ruleset', async (req, res) => {
    if (demo) fail(409, 'Connect GitHub first')
    res.attachment('relay-ruleset.json').json(template(env.GH_APP_ID))
  })
  app.get('/api/repos/:repo/protection', async (req, res) => {
    if (demo) fail(409, 'Connect GitHub first')
    const r = await req.workspace((t) =>
      t.one('select * from repos where id=$1 and not disabled', [req.repo.id]),
    )
    const call = installationRequests(db, r, await appClient(r))
    try {
      res.json(await inspectBranch(call, r.branch, env.GH_APP_ID))
    } catch (e) {
      if (e.limited) {
        res.set('Retry-After', String(e.after))
        fail(429, 'GitHub is limiting requests. Check System status for the retry time.')
      }
      fail(409, 'Cannot inspect active rules. Check permissions and plan eligibility on GitHub.')
    }
  })
  if (mcp) hostedMcp(app, db, origin)
  app.post('/api/repos/:repo/agents', async (req, res) =>
    res.json(await req.workspace((t) => addAgent(t, req.repo.id, req.body, req.user.login))),
  )
  app.post('/api/repos/:repo/agents/:id/rotate', async (req, res) =>
    res.json(
      await req.workspace((t) => rotateKey(t, req.repo.id, req.params.id, req.body, req.user.login)),
    ),
  )
  app.post('/api/repos/:repo/agents/:id/revoke', async (req, res) => {
    await req.workspace(async (t) => {
      await revoke(t, req.repo.id, req.params.id)
      await freezeRuns(t, req.repo.id, 'Agent revoked', req.params.id)
    })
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
      if (input.paused) await freezeRuns(t, req.repo.id, 'Repository paused by ' + req.user.login)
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
    await req.workspace(async (t) => {
      await decide(t, req.repo.id, req.body, req.user.login)
      await freezeRuns(t, req.repo.id, 'Conflicting assignment paused', null, true)
    })
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/resume/:num', async (req, res) => {
    await req.workspace((t) => resume(t, req.repo.id, req.params.num, req.user.login, req.body.pauseId))
    res.json({ ok: true })
  })
  app.post('/api/repos/:repo/rules/:id/remove', async (req, res) => {
    await req.workspace((t) => removeRule(t, req.repo.id, req.params.id, req.user.login))
    res.json({ ok: true })
  })
  app.use('/v1', (req, res, next) => {
    const digest = hash((req.get('Authorization') || '').replace(/^Bearer /, ''))
    req.workspace = (fn) =>
      db.tx(async (t) => {
        // Rotation, revocation and disconnect take this same repository lock.
        // Read the credential again after waiting so a superseded key cannot act.
        const mode = req.method === 'GET' || req.method === 'HEAD' ? 'share' : 'update'
        const repo = await t.one(
          `select id from repos where not disabled and id=
        (select repo from agents where secret=$1 and not revoked and (key_expires is null or key_expires>clock_timestamp())) for ${mode}`,
          [digest],
        )
        if (!repo) fail(401, 'Invalid or expired agent key')
        const a = await t.one(
          `select id, (last_contact is null or last_contact<now()-interval '30 seconds') refresh
       from agents where repo=$1 and secret=$2 and not revoked and (key_expires is null or key_expires>clock_timestamp())`,
          [repo.id, digest],
        )
        if (!a) fail(401, 'Invalid or expired agent key')
        if (a.refresh)
          await t.all(
            "update agents set last_contact=clock_timestamp() where id=$1 and (last_contact is null or last_contact<now()-interval '30 seconds')",
            [a.id],
          )
        req.owner = a.id
        req.repo = repo
        return fn(t)
      })
    next()
  })
  if (!publicFree) runRoutes(app, db, demo, client, runModel)
  app.post('/v1/comparisons', async (req, res) =>
    res.json(await req.workspace((t) => reportComparison(t, req.repo.id, req.owner, req.body))),
  )
  app.get('/v1/leases', async (req, res) =>
    res.json(
      await req.workspace((t) =>
        t.all(
          'select * from leases where agent=$1 and not controlled and released is null and expires>clock_timestamp()',
          [req.owner],
        ),
      ),
    ),
  )
  app.post('/v1/leases/:id/intent', async (req, res) =>
    res.json(await req.workspace((t) => publish(t, req.repo.id, req.owner, req.params.id, req.body))),
  )
  app.get('/v1/status', async (req, res) =>
    res.json(await req.workspace((t) => instructions(t, req.owner))),
  )
  app.get('/v1/status/:id', async (req, res) =>
    res.json(await req.workspace((t) => instructions(t, req.owner, z.uuid().parse(req.params.id)))),
  )
  app.post('/v1/next', async (req, res) => {
    const result = await req.workspace((t) => reserveNext(t, req.repo.id, req.owner, req.body))
    res.status(result.error ? 409 : 200).json(result)
  })
  app.post('/v1/leases/:id/ack', async (req, res) =>
    res.json(
      await req.workspace((t) => acknowledge(t, req.repo.id, req.owner, req.params.id, req.body)),
    ),
  )
  app.post('/v1/leases/:id/check', async (req, res) =>
    res.json(await req.workspace((t) => checkWork(t, req.owner, req.params.id, req.body))),
  )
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
  // Keep practice materials outside the public assets mount on hosted sites.
  for (const file of ['login-lab.html', 'login-lab.js']) {
    app.get(
      '/' + file,
      (req, res, next) => {
        res.set('Cache-Control', 'private, no-store')
        res.set('X-Robots-Tag', 'noindex')
        if (publicFree) return res.sendStatus(410)
        return requireSession(req, res, next)
      },
      (req, res) => res.sendFile(resolve('dist', file)),
    )
  }
  app.use('/assets', express.static(resolve('dist/assets'), { index: false, redirect: false }))
  app.get('/icon.svg', (req, res) => res.sendFile(resolve('dist/icon.svg')))
  // The public walkthrough has its own entry point. It never loads the authenticated app.
  if (publicFree) app.get('/demo', (req, res) => res.sendFile(resolve('dist/demo.html')))
  const home = resolve('dist/index.html')
  const tag = !demo && ownershipTag(env)
  const host = tag && new URL(origin).host
  const verifiedPage = tag && readFileSync(home, 'utf8').replace('</head>', tag + '</head>')
  if (tag && !verifiedPage.includes(tag)) throw Error('Missing homepage head for site verification')
  app.get(['/', '/index.html'], (req, res) => {
    if (tag && req.get('host')?.toLowerCase() === host)
      return res.set('Cache-Control', 'no-store').type('html').send(verifiedPage)
    res.sendFile(home)
  })
  app.use((req, res) => res.status(404).type('text').send('Page not found.'))
  app.use((err, req, res, next) => {
    if (err instanceof z.ZodError)
      return res
        .status(400)
        .json({ error: err.issues.map((i) => i.path.join('.') + ' ' + i.message).join(', ') })
    if (err.code === '23505')
      return res.status(409).json({ error: 'That name or request already exists.' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' })
    if (err.status === 503 && err.code === 'RELAY_PERMISSION_UNAVAILABLE')
      return res
        .status(503)
        .json({ error: 'GitHub could not confirm your permissions. Try again shortly.' })
    if (err.status && err.status < 500)
      return res.status(err.status).json({ error: err.message, ...err.extra })
    console.error('Request failed', res.get('X-Request-Id'), err.code || err.http || err.name)
    res.status(500).json({ error: 'Request failed. Check the service configuration and try again.' })
  })
  return app
}
