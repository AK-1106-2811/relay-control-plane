import { randomUUID, timingSafeEqual } from 'node:crypto'
import { hash } from './db.js'

async function gauges(db) {
  return db.one(`select
    count(*) as jobs,
    count(*) filter (where attempts>0) as retrying_jobs,
    count(*) filter (where owner is not null and until_time>=now()) as running_jobs,
    count(*) filter (where owner is not null and until_time<now()) as abandoned_jobs,
    count(*) filter (where limited and (owner is null or until_time<now())) as github_waiting_jobs,
    coalesce(max(greatest(0,extract(epoch from now()-due))) filter
      (where not limited and (owner is null or until_time<now())),0)::bigint as oldest_due_seconds,
    (select count(*) from github_limits where retry_at>now()) as github_limited_installations,
    (select count(*) from repos where not disabled and id<>'demo' and
      coalesce(synced,created)<now()-interval '45 minutes') as stale_repositories,
    (select count(*) from waitlist w join repos r on r.id=w.repo
      where not r.disabled and w.expires>now()) as waiting_agents,
    (select count(*) from subscriptions where state='active' and
      (checked is null or checked<now()-interval '2 hours')) as stale_subscriptions
    from (
      select j.*,g.retry_at is not null as limited from jobs j
      join repos r on r.id=j.repo
      left join github_limits g on g.installation=r.installation and g.retry_at>now()
    ) queue`)
}

export function operations(app, db, secret) {
  let requests = 0,
    failures = 0
  app.locals.draining = false
  app.use((req, res, next) => {
    const id = randomUUID()
    res.set('X-Request-Id', id)
    requests++
    res.once('finish', () => {
      if (res.statusCode >= 500) failures++
    })
    if (app.locals.draining && req.path !== '/livez')
      return res.set('Connection', 'close').status(503).json({ ok: false })
    next()
  })
  app.get('/livez', (_req, res) => res.set('Cache-Control', 'no-store').json({ ok: true }))
  let probe
  app.get(['/healthz', '/readyz'], async (_req, res) => {
    res.set('Cache-Control', 'no-store')
    // Reuse a pending query if the database is slow or unreachable.
    if (!probe)
      probe = db
        .one('select 1 from jobs limit 1')
        .then(
          () => true,
          () => false,
        )
        .finally(() => {
          probe = null
        })
    let timer
    const ok = await Promise.race([
      probe,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), 3000)
      }),
    ])
    clearTimeout(timer)
    if (!ok || app.locals.draining) return res.status(503).json({ ok: false })
    res.json({ ok: true })
  })
  app.get('/metrics', async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (
      !secret ||
      !timingSafeEqual(
        Buffer.from(hash(req.get('authorization') || '')),
        Buffer.from(hash('Bearer ' + secret)),
      )
    )
      return res.sendStatus(404)
    const metrics = await gauges(db)
    const lines = []
    for (const [name, value] of Object.entries({
      ...metrics,
      http_requests_total: requests,
      http_errors_total: failures,
    })) {
      lines.push(
        '# TYPE relay_' + name + ' ' + (name.endsWith('_total') ? 'counter' : 'gauge'),
        'relay_' + name + ' ' + value,
      )
    }
    res.type('text/plain; version=0.0.4; charset=utf-8').send(lines.join('\n') + '\n')
  })
}

export function drain(server, stops, db) {
  let pending
  return () => {
    if (!pending)
      pending = (async () => {
        const closed = new Promise((resolve) => server.close(resolve))
        const results = await Promise.allSettled([
          closed,
          ...stops.map((stop) => Promise.resolve().then(stop)),
        ])
        await db.close()
        const failure = results.find((r) => r.status === 'rejected')
        if (failure) throw failure.reason
      })()
    return pending
  }
}

export function onShutdown(close, markDraining) {
  let stopping = false
  function shutdown() {
    if (stopping) return
    stopping = true
    markDraining()
    const deadline = setTimeout(() => {
      console.error('Shutdown timed out. Outstanding jobs will resume after their claims expire.')
      process.exit(1)
    }, 25000)
    deadline.unref()
    close()
      .catch(() => {
        console.error('Failed to drain service')
        process.exitCode = 1
      })
      .finally(() => clearTimeout(deadline))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
