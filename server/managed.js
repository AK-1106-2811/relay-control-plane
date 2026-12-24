import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import express from 'express'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { existsSync } from 'node:fs'
import { connect, token, enqueue } from './db.js'
import { application } from './app.js'
import { appClient, ingest } from './github.js'
import { checkService } from './free.js'
import { runOne, maintain, workers } from './worker.js'
import { drain, onShutdown } from './operations.js'
import { ownershipTag, validateDatabase, validateRuntime } from './config.js'
import { lessonReview } from './lesson.js'
import { queueTimer } from './leases.js'
import { pathToFileURL } from 'node:url'

export function seal(config, key) {
  const iv = randomBytes(12)
  const aes = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv)
  const ct = Buffer.concat([aes.update(JSON.stringify(config)), aes.final()])
  return Buffer.concat([iv, aes.getAuthTag(), ct]).toString('base64')
}
export function unseal(payload, key) {
  const bytes = Buffer.from(payload, 'base64')
  const aes = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), bytes.subarray(0, 12))
  aes.setAuthTag(bytes.subarray(12, 28))
  return JSON.parse(Buffer.concat([aes.update(bytes.subarray(28)), aes.final()]).toString('utf8'))
}
export function manifest(origin, owner, staging = false) {
  return {
    name: (staging ? 'Relay Staging ' : 'Relay Lessons ') + owner,
    url: origin,
    hook_attributes: { url: origin + '/webhooks/github', active: true },
    redirect_url: origin + '/setup/return',
    callback_urls: [origin + '/auth/callback'],
    setup_url: origin + '/auth/github',
    public: false,
    default_permissions: { checks: 'write', contents: 'read', issues: 'read', pull_requests: 'read' },
    // Staging has no merge queue permission. GitHub rejects unmatched event subscriptions.
    default_events: ['pull_request', 'issues', 'check_run', ...(staging ? ['push'] : [])],
  }
}
export function restrictedClient(call, branch) {
  return async (path, ...rest) => {
    if (path.startsWith('/pulls?')) path += '&base=' + encodeURIComponent(branch)
    const result = await call(path, ...rest)
    if (/^\/pulls\/\d+$/.test(path) && result.base.ref !== branch)
      throw Error('Branch changed during review')
    return result
  }
}
function startJobs(db, repo, branch) {
  const client = async (r) => {
    if (r.id !== repo) throw Error('Unexpected repository')
    return restrictedClient(await appClient(r), branch)
  }
  let timer,
    running = false,
    again = false,
    closed = false
  // One free instance. A webhook wakes the queue, while an empty queue goes completely idle.
  async function drain() {
    if (running) {
      again = true
      return
    }
    if (closed) return
    clearTimeout(timer)
    running = true
    try {
      do {
        again = false
        while (!closed && (await runOne(db, client, lessonReview))) {}
        const next = await db.one(
          `select min(extract(epoch from (greatest(due,g.retry_at,case when owner is not null then until_time else due end)-now()))) seconds
           from jobs j join repos r on j.repo=r.id left join github_limits g on g.installation=r.installation`,
        )
        if (next?.seconds != null)
          timer = setTimeout(drain, Math.max(1200, Number(next.seconds) * 1000 + 50))
      } while (again && !closed)
    } catch (e) {
      console.error('Worker retry', e.code || e.name)
      timer = setTimeout(drain, 30000)
    } finally {
      running = false
    }
  }
  async function recover() {
    try {
      await maintain(db)
      await db.tx(async (t) => {
        const r = await t.one('select id from repos where id=$1 and not disabled for update', [repo])
        if (r && !(await t.one('select 1 from jobs where repo=$1', [repo]))) await enqueue(t, repo)
      })
    } catch (e) {
      console.error('Recovery failed', e.code || e.name)
    }
    await drain()
  }
  process.on('relay:queued', drain)
  const reconciliation = setInterval(recover, 3600000)
  const stopQueue = queueTimer(db)
  recover()
  return async () => {
    closed = true
    clearTimeout(timer)
    clearInterval(reconciliation)
    await stopQueue()
    process.off('relay:queued', drain)
    while (running) await new Promise((resolve) => setTimeout(resolve, 100))
  }
}
function verificationFile(env) {
  const name = env.RELAY_STAGING_GOOGLE_FILE
  if (!name || env.MODE !== 'staging' || env.PRACTICE_BRANCH) return null
  if (!/^google[a-f0-9]{16}\.html$/.test(name))
    throw Error('Invalid RELAY_STAGING_GOOGLE_FILE. Use the Google verification filename only.')
  return name
}

export function validateStaging(env) {
  validateRuntime(env)
  verificationFile(env)
  if (env.RELAY_STAGING_REVIEWER_ID) {
    const ids = [env.RELAY_OWNER_ID, env.RELAY_REPO_ID, env.RELAY_STAGING_REVIEWER_ID]
    if (
      ids.some((id) => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) ||
      env.RELAY_STAGING_REVIEWER_ID === env.RELAY_OWNER_ID
    )
      throw Error('Staging review needs one repository ID and distinct owner and reviewer IDs')
  }
  if (env.RELAY_STAGING_HOLD !== undefined && !['true', 'false'].includes(env.RELAY_STAGING_HOLD))
    throw Error('RELAY_STAGING_HOLD must be true or false')
  if (
    env.MODE !== 'staging' ||
    env.PRACTICE_BRANCH ||
    env.MODEL_URL ||
    env.MODEL_NAME ||
    env.MODEL_KEY ||
    (env.BILLING_MODE && env.BILLING_MODE !== 'self-hosted') ||
    env.STRIPE_SECRET_KEY ||
    env.STRIPE_WEBHOOK_SECRET ||
    env.STRIPE_PRICE_ID ||
    env.STRIPE_LIVE === 'true' ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
    (env.RELAY_REPO_ID && !/^\d+$/.test(env.RELAY_REPO_ID))
  )
    throw Error('Staging requires isolated local checks with payments disabled')
  validateDatabase(env.DATABASE_URL)
}

// Keep the agent protocol and signed deliveries working during a browser incident.
// Install before setup and session routes, including on a fresh instance.
export function stagingAccess(root, env) {
  // Serve only the operator-selected proof, even during the browser hold.
  // No user-controlled HTML, filesystem path or forwarded hostname is used.
  const file = verificationFile(env)
  if (file) {
    const host = new URL(env.ORIGIN).host
    root.get('/' + file, (req, res) => {
      res.set('Cache-Control', 'no-store')
      if (req.path !== '/' + file || req.get('host')?.toLowerCase() !== host) return res.sendStatus(404)
      res
        .set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
        .type('html')
        .send('google-site-verification: ' + file)
    })
  }
  root.all(['/login-lab.html', '/login-lab.js'], (_req, res) =>
    res
      .set('Cache-Control', 'no-store')
      .status(410)
      .type('text')
      .send('Exercise unavailable on staging.'),
  )
  if (env.RELAY_STAGING_HOLD !== 'true') return
  const host = new URL(env.ORIGIN).host
  const tag = ownershipTag(env)
  root.use((req, res, next) => {
    if (
      ['/livez', '/readyz', '/healthz', '/metrics'].includes(req.path) ||
      req.path.startsWith('/v1/') ||
      (req.method === 'POST' && req.path === '/webhooks/github')
    )
      return next()
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    })
    if (['GET', 'HEAD'].includes(req.method) && ['/', '/index.html'].includes(req.path)) {
      const verification = req.get('host')?.toLowerCase() === host ? tag : ''
      return res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Relay staging · Access paused</title>${verification}</head>
<body><main><h1>Relay staging</h1><p>Browser access is paused while we investigate a security warning.</p>
<p>Keep this site closed until the owner confirms the warning has cleared.</p></main></body></html>`)
    }
    res.status(503).type('text').send('Browser access is paused on Relay staging.')
  })
}
export async function serve({ staging = false } = {}) {
  if (existsSync('/etc/secrets/relay.env')) process.loadEnvFile('/etc/secrets/relay.env')
  const env = process.env
  if (staging) validateStaging(env)
  const origin = env.RENDER_EXTERNAL_URL || env.ORIGIN
  const owner = env.RELAY_OWNER_ID,
    repo = env.RELAY_REPO_ID,
    branch = env.PRACTICE_BRANCH
  if (
    !/^https:\/\/[a-z0-9.-]+$/.test(origin) ||
    !env.DATABASE_URL ||
    !/^[a-f0-9]{64}$/.test(env.RELAY_MASTER_KEY) ||
    !/^\d+$/.test(owner) ||
    (!staging && (!/^\d+$/.test(repo) || !/^relay-lab\/[a-zA-Z0-9_-]+$/.test(branch)))
  )
    throw Error('Invalid private pilot settings')
  Object.assign(env, { ORIGIN: origin, MODEL_NAME: staging ? '' : 'git-lesson-v1', PROXY_HOPS: '1' })
  const db = await connect(env.DATABASE_URL)
  await checkService(db, env)
  await db.all(
    'create table if not exists relay_registration(singleton boolean primary key default true check(singleton),encrypted text not null)',
  )
  const root = express()
  root.set('trust proxy', 1)
  root.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'form-action': ["'self'", 'https://github.com'], 'frame-ancestors': ["'none'"] },
      },
    }),
  )
  if (staging) stagingAccess(root, env)
  root.use(cookieParser())
  root.get('/livez', (_req, res) => res.json({ ok: true }))
  let inner, stop
  function enable(config) {
    if (inner) return
    Object.assign(env, config)
    if (staging) {
      inner = application(db, false, ingest, null)
      const stops = [workers(db), queueTimer(db)]
      stop = () => Promise.all(stops.map((end) => end()))
      return
    }
    inner = application(db, false, async (t, event, delivery, p) => {
      if (['installation', 'installation_repositories', 'github_app_authorization'].includes(event))
        return ingest(t, event, delivery, p)
      if (String(p.repository?.id) !== repo || !['pull_request', 'issues', 'check_run'].includes(event))
        return 'ignored'
      if (
        event === 'pull_request' &&
        p.pull_request?.base?.ref !== branch &&
        p.changes?.base?.ref?.from !== branch
      )
        return 'ignored'
      return ingest(t, event, delivery, p)
    })
    stop = startJobs(db, repo, branch)
  }
  const row = await db.one('select encrypted from relay_registration')
  if (row) enable(unseal(row.encrypted, env.RELAY_MASTER_KEY))
  const noStore = (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  }
  root.use('/setup', noStore, rateLimit({ limit: 15, windowMs: 60000 }))
  root.get('/setup', (req, res) => {
    if (inner) return res.redirect('/')
    const state = token()
    res.cookie('__Host-registration', state, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 600000,
      path: '/',
    })
    const spec = JSON.stringify(manifest(origin, owner, staging))
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
    res.type('html')
      .send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Relay · Connect GitHub</title><style>body{background:#f7f8fd;color:#202439;font:16px/1.6 system-ui;margin:0;padding:8vh 5%}main{margin:auto;background:white;box-shadow:0 6px 30px #19193a09;border:1px solid #e1e4ed;padding:clamp(18px,5vw,46px);max-width:480px;border-radius:20px}b{color:#6253ed;font-size:21px}h1{line-height:1.2;letter-spacing:-1px}li{margin:16px 0}button{background:#6253ed;color:white;font:600 15px system-ui;padding:15px 20px;width:100%;border:none;border-radius:10px;cursor:pointer}small{display:block;margin-top:18px;color:#636d7d}</style></head>
  <body><main><b>Relay${staging ? ' · Staging' : ''}</b><h1>Connect your ${staging ? 'test' : 'practice'} repository</h1>
  <ol><li>Create a private GitHub App owned by your account.</li><li>Choose <strong>Only select repositories</strong> and select your ${staging ? 'isolated test' : 'training'} repository.</li><li>Sign in with GitHub to open Relay and start the checks.</li></ol>
  <form method="post" action="https://github.com/settings/apps/new?state=${state}"><input type="hidden" name="manifest" value="${spec}"><button>Create private GitHub App →</button></form>
  <small>GitHub grants read access to code, issues and PRs, plus permission to publish checks. Relay cannot push commits or merge PRs. ${staging ? 'Local review only. AI and payments are disabled.' : 'This pilot compares Git exercises without sending code to an external model.'}</small></main></body></html>`)
  })
  root.get('/setup/return', async (req, res) => {
    if (inner) return res.redirect('/')
    if (
      !req.query.state ||
      req.query.state !== req.cookies['__Host-registration'] ||
      typeof req.query.code !== 'string' ||
      !/^[A-Za-z0-9_-]{6,200}$/.test(req.query.code)
    )
      return res.status(403).send('Registration expired. Reopen setup.')
    res.clearCookie('__Host-registration', { path: '/', secure: true })
    const result = await fetch(
      'https://api.github.com/app-manifests/' + req.query.code + '/conversions',
      {
        method: 'POST',
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'relay-lessons' },
        signal: AbortSignal.timeout(15000),
      },
    )
    if (!result.ok)
      return res
        .status(409)
        .send('GitHub could not complete registration. Check the app under Developer settings.')
    const app = await result.json()
    if (
      String(app.owner?.id) !== owner ||
      !app.pem ||
      !app.client_secret ||
      !app.webhook_secret ||
      !app.slug
    )
      return res.status(403).send('Only the configured owner may register this service.')
    const config = {
      GH_APP_ID: String(app.id),
      GH_APP_SLUG: app.slug,
      GH_CLIENT_ID: app.client_id,
      GH_CLIENT_SECRET: app.client_secret,
      GH_PRIVATE_KEY: app.pem,
      GH_WEBHOOK_SECRET: app.webhook_secret,
    }
    const inserted = await db.one(
      'insert into relay_registration(encrypted) values($1) on conflict do nothing returning singleton',
      [seal(config, env.RELAY_MASTER_KEY)],
    )
    if (!inserted) return res.status(409).send('Already configured')
    enable(config)
    res.redirect('https://github.com/apps/' + app.slug + '/installations/new')
  })
  root.use((req, res, next) => {
    if (inner) return inner(req, res, next)
    if (req.path === '/') return res.redirect('/setup')
    res.status(503).json({ error: 'Awaiting GitHub registration' })
  })
  root.use((e, req, res, next) => {
    console.error('Setup error', e.code || e.name)
    res.status(500).send('Setup failed. Check the service log.')
  })
  const service = root.listen(Number(env.PORT || 4310), '0.0.0.0', () =>
    console.log(
      staging
        ? env.RELAY_STAGING_HOLD === 'true'
          ? 'Relay staging ready with browser access paused'
          : 'Relay staging ready'
        : 'Relay pilot ready',
    ),
  )
  const shutdown = drain(service, [() => stop?.()], db)
  onShutdown(shutdown, () => {
    if (inner) inner.locals.draining = true
  })
  return { service, shutdown }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await serve()
