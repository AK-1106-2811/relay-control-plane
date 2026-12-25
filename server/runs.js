import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { lock, fail, log, enqueue } from './db.js'
import { reserve, handoff } from './leases.js'
import { intent, runtime, snapshotFiles, unchanged, generate, validateDraft, patch } from './drafts.js'

const fields = `r.id,r.agent,r.issue,r.paths,r.goal,r.plan,r.outcome,r.state,r.reason,r.revision,r.provider,r.actor,r.created,r.updated,r.base,a.name,l.branch,l.expires`
const join = ` from controlled_runs r join agents a on a.id=r.agent left join leases l on l.id=r.lease `
const active = `not a.revoked and (a.key_expires is null or a.key_expires>clock_timestamp()) and
 ((r.lease is null and r.created>clock_timestamp()-interval '24 hours') or
 (l.released is null and l.expires>clock_timestamp()))`
const current = `r.state not in ('expired','stopped')`
const held = `exists(select 1 from holds h where h.repo=r.repo and h.issue=r.issue)`
const event = (t, r, note) =>
  log(t, r.repo, 'run', 'Run ' + r.id.slice(0, 8) + ' · #' + r.issue + ' · ' + note)
export async function runs(t, repo) {
  return t.all(
    `select ${fields},${held} as held,${active} as active ${join} where r.repo=$1 order by (${current}) desc,r.updated desc limit 60`,
    [repo],
  )
}
async function read(t, repo, id) {
  const row = await t.one(
    `select r.*,a.name,l.branch,l.expires,${held} as held,${active} as active ${join} where r.repo=$1 and r.id=$2`,
    [repo, z.uuid().parse(id)],
  )
  if (!row) fail(404, 'Run unavailable.')
  return row
}
async function transition(t, r, state, reason, extra = {}) {
  const { draft = r.draft, base = r.base, expected = r.expected, lease = r.lease } = extra
  await t.all(
    `update controlled_runs set state=$2,reason=$3,revision=revision+1,updated=clock_timestamp(),
 draft=$4,base=$5,expected=$6,lease=$7 where id=$1`,
    [r.id, state, reason, draft ? JSON.stringify(draft) : null, base, expected, lease],
  )
  await event(t, r, state + ' · ' + reason)
}
export async function submit(t, repo, agent, body, actor, config) {
  await lock(t, repo)
  if (!config) fail(409, 'Managed execution is not configured for this project.')
  const data = intent.parse(body)
  const a = await t.one(
    'select name from agents where repo=$1 and id=$2 and not revoked and (key_expires is null or key_expires>clock_timestamp())',
    [repo, z.uuid().parse(agent)],
  )
  if (!a) fail(409, 'Choose an active agent.')
  // The repository row lock serializes retries even across API workers.
  // A new agent, provider or plan is a different assignment.
  const existing = await t.one(
    `select r.id,r.state ${join} where r.repo=$1 and r.agent=$2 and r.issue=$3
     and r.goal=$4 and r.plan=$5 and r.outcome=$6 and r.provider=$7
     and r.paths @> $8::text[] and r.paths <@ $8::text[] and ${current} and ${active}
     order by r.created desc limit 1`,
    [repo, agent, data.issue, data.goal, data.plan, data.outcome, config.label, data.paths],
  )
  if (existing) return { ...existing, reused: true }
  const count = await t.one(
    `select count(*) as n,count(*) filter(where agent=$2 and state='requested') as pending from controlled_runs r where repo=$1 and ${current}`,
    [repo, agent],
  )
  if (+count.n >= 40 || +count.pending >= 3)
    fail(409, 'Close outstanding runs first. Limit 40 active or three requests per agent.')
  const id = randomUUID()
  await t.all(
    `insert into controlled_runs(id,repo,agent,issue,paths,goal,plan,outcome,actor,state,reason,provider)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,'requested','Awaiting administrator approval',$10)`,
    [
      id,
      repo,
      agent,
      data.issue,
      data.paths,
      data.goal,
      data.plan,
      data.outcome,
      actor || a.name,
      config.label,
    ],
  )
  await event(t, { id, repo, issue: data.issue }, 'requested by ' + (actor || a.name) + ' for ' + a.name)
  return { id, state: 'requested' }
}

async function end(t, r, state, reason) {
  await transition(t, r, state, reason, {
    draft: null,
    expected: state === 'expired' && r.state === 'exported' ? r.expected : null,
  })
  if (r.lease) {
    await t.all('update leases set released=coalesce(released,clock_timestamp()) where id=$1', [r.lease])
    await handoff(t, r.repo)
    if (r.repo !== 'demo') await enqueue(t, r.repo)
  }
}
// Drop abandoned source copies, release reservations and recover interrupted
// calls. Never replay a paid request automatically after a crash.
export async function sweepRuns(db) {
  const candidates = await db.all(`select distinct r.repo ${join} where ${current} and
 (not (${active}) or (r.state='running' and r.updated<now()-interval '2 minutes'))`)
  for (const { repo } of candidates)
    await db.tx(async (t) => {
      if (
        !(await t.one('select id from repos where id=$1 and not disabled for update skip locked', [
          repo,
        ]))
      )
        return
      const stale = await t.all(
        `select r.*,${active} as active ${join} where r.repo=$1 and ${current} and
 (not (${active}) or (r.state='running' and r.updated<now()-interval '2 minutes'))`,
        [repo],
      )
      for (const r of stale) {
        if (!r.active) await end(t, r, 'expired', 'Assignment or access ended')
        else await transition(t, r, 'paused', 'Interrupted run. Check the provider before retrying.')
      }
    })
  await db.all(
    "delete from controlled_runs where lease is null and state in ('expired','stopped') and updated<now()-interval '30 days'",
  )
}
export async function freezeRuns(t, repo, reason, agent = null, heldOnly = false) {
  const rows = await t.all(
    `select * from controlled_runs r where repo=$1 and state='running' and ($2::uuid is null or agent=$2) and (not $3::boolean or ${held})`,
    [repo, agent, heldOnly],
  )
  for (const r of rows) await transition(t, r, 'paused', reason)
}
function usable(repo, r, config) {
  if (!r.active || repo.paused || r.held)
    fail(423, 'Reservation, issue or project is on hold or expired.')
  if (!config || r.provider !== config.label)
    fail(409, 'Execution provider changed. Stop and request a new run.')
}

async function policy(t, id, body, actor, config) {
  const repo = await lock(t, id)
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(body)
  if (enabled && !config) fail(409, 'Configure the managed provider first.')
  if (
    enabled &&
    (await t.one(
      `select 1 from leases where repo=$1 and not controlled and released is null and expires>clock_timestamp()
 union all select 1 from waitlist where repo=$1 and expires>clock_timestamp() limit 1`,
      [id],
    ))
  )
    fail(409, 'Release ordinary reservations and clear the waiting list first.')
  await t.all('update repos set managed_only=$2 where id=$1', [id, enabled])
  await log(
    t,
    repo.id,
    'run',
    'Managed-only reservations ' + (enabled ? 'enabled' : 'disabled') + ' by ' + actor,
  )
  if (id !== 'demo') await enqueue(t, id)
  return { ok: true }
}

export function runRoutes(app, db, demo, client, model = generate) {
  const config = (req) => (req.user?.practice ? null : runtime(req.repo.id, demo))
  const root = '/api/repos/:repo/runs'
  const controllers = new Map()
  const inFlight = new Set()
  app.locals.stopRuns = async () => {
    for (const c of controllers.values()) c.abort()
    await Promise.allSettled(inFlight)
  }
  app.post(root + '/policy', async (req, res) =>
    res.json(await req.workspace((t) => policy(t, req.repo.id, req.body, req.user.login, config(req)))),
  )
  app.post(root, async (req, res) => {
    const { agent, ...body } = req.body
    res.json(
      await req.workspace((t) => submit(t, req.repo.id, agent, body, req.user.login, config(req))),
    )
  })
  app.post('/v1/runs', async (req, res) =>
    res.json(await req.workspace((t) => submit(t, req.repo.id, req.owner, req.body, null, config(req)))),
  )
  app.get('/v1/runs/:id', async (req, res) =>
    res.json(
      await req.workspace(async (t) => {
        const row = await read(t, req.repo.id, req.params.id)
        if (row.agent !== req.owner) fail(404, 'Run unavailable.')
        return {
          id: row.id,
          state: row.state,
          reason: row.reason,
          expires: row.expires,
          held: row.held,
          active: row.active,
        }
      }),
    ),
  )
  app.post(root + '/:id/:action', async (req, res) => {
    const { id, action } = req.params
    const input = z
      .object({
        revision: z.number().int().positive(),
        reason: z.string().trim().min(3).max(180).optional(),
        base: z.string().max(64).optional(),
      })
      .strict()
      .parse(req.body)
    const actor = req.user.login
    const provider = config(req)
    const checked = (fn) =>
      req.workspace(async (t) => {
        const repo = await lock(t, req.repo.id)
        const r = await read(t, repo.id, id)
        if (r.revision !== input.revision || ['expired', 'stopped'].includes(r.state))
          fail(409, 'Run changed. Refresh before deciding.')
        return fn(t, r, repo)
      })
    const result = await checked(async (t, r, repo) => {
      if (action === 'stop') {
        if (!input.reason) fail(400, 'Give a reason for stopping.')
        await end(t, r, 'stopped', actor + ' · ' + input.reason)
      } else if (action === 'pause' && ['ready', 'running', 'review'].includes(r.state)) {
        if (!input.reason) fail(400, 'Give a reason for pausing.')
        await transition(t, r, 'paused', actor + ' · ' + input.reason)
      } else {
        usable(repo, r, provider)
        if (action === 'approve' && r.state === 'requested') {
          const result = await reserve(
            t,
            repo.id,
            { issue: r.issue, paths: r.paths, ttl: repo.ttl },
            r.agent,
            null,
            true,
          )
          if (result.error) {
            await transition(t, r, 'requested', result.error)
            return { blocked: result.error }
          }
          await t.all('update leases set controlled=true where id=$1', [result.lease.id])
          await transition(t, r, 'ready', 'Approved by ' + actor, { lease: result.lease.id })
        } else if (action === 'resume' && r.state === 'paused') {
          await transition(t, r, r.draft ? 'review' : 'ready', 'Resumed by ' + actor)
        } else if (action === 'inspect' && ['review', 'exported'].includes(r.state)) {
          return { draft: r.draft, base: r.base }
        } else if (action === 'prepare' && r.state === 'ready') {
          return { prepare: true, r, repo }
        } else if (action === 'start' && r.state === 'ready' && input.base && input.base === r.base) {
          const limits = await t.one(
            `select
           (select count(*) from controlled_runs where repo=$1 and state='running') as running,
           (select count(*) from events where repo=$1 and kind='run_start' and at>clock_timestamp()-interval '24 hours') as starts`,
            [repo.id],
          )
          if (+limits.running >= 4 || +limits.starts >= 100)
            fail(429, 'Up to four concurrent runs and 100 starts per project in 24 hours.')
          await log(
            t,
            repo.id,
            'run_start',
            'Run ' + id.slice(0, 8) + ' · #' + r.issue + ' · start authorised by ' + actor,
          )
          await transition(t, r, 'running', 'Started by ' + actor, { base: input.base })
          return { start: true, r: { ...r, base: input.base, revision: r.revision + 1 }, repo }
        } else if (action === 'export' && ['review', 'exported'].includes(r.state)) {
          return { download: true, repo, base: r.base }
        } else fail(409, 'Action unavailable in this state.')
      }
      return { ok: true }
    })
    if (result.prepare) {
      let snap
      try {
        snap = await snapshotFiles(demo ? null : await client(result.repo), result.repo, result.r, demo)
      } catch {
        fail(
          409,
          'Check the open issue, default branch and file list. Use existing regular UTF-8 files up to 32 KB each.',
        )
      }
      await checked(async (t, r, repo) => {
        usable(repo, r, provider)
        await transition(t, r, 'ready', 'Files prepared by ' + actor, { base: snap.base })
      })
      return res.json({ base: snap.base, files: snap.files, revision: input.revision + 1 })
    }
    if (result.download) {
      await unchanged(demo ? null : await client(result.repo), result.repo, result.base, demo)
      return res.json(
        await checked(async (t, r, repo) => {
          usable(repo, r, provider)
          await transition(t, r, 'exported', 'Approved for export by ' + actor)
          if (!demo) await enqueue(t, repo.id)
          return { patch: patch(r.draft) }
        }),
      )
    }
    if (result.start) {
      const { r, repo } = result
      const controller = new AbortController()
      controllers.set(id, controller)
      res.status(202).json({ state: 'running' })
      if (app.locals.draining) controller.abort()
      const task = execute(db, r, repo, provider, model, client, controller)
        .catch(() => console.error('Managed run interrupted'))
        .finally(() => {
          if (controllers.get(id) === controller) controllers.delete(id)
          inFlight.delete(task)
        })
      inFlight.add(task)
      return
    }
    if (['stop', 'pause'].includes(action)) controllers.get(id)?.abort()
    res.json(result)
  })
}

async function execute(db, run, repo, config, model, client, controller) {
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)])
  const guard = (fn) =>
    db.tx(async (t) => {
      const currentRepo = await lock(t, repo.id)
      const r = await read(t, repo.id, run.id)
      if (r.state !== 'running' || r.revision !== run.revision) throw Error('Superseded')
      usable(currentRepo, r, config)
      signal.throwIfAborted()
      return fn?.(t, r)
    })
  let busy = false
  const timer = setInterval(async () => {
    if (busy) return
    busy = true
    try {
      await guard()
    } catch {
      controller.abort()
    } finally {
      busy = false
    }
  }, 1500)
  let reason = 'Source unavailable. Check the issue and files.'
  try {
    await guard()
    const call = config.demo ? null : await client(repo)
    const snap = await snapshotFiles(call, repo, run, config.demo)
    reason = 'Starting version changed. Prepare the files again.'
    if (snap.base !== run.base) throw Error()
    await guard()
    reason = 'Provider failed or timed out. No edits accepted.'
    const answer = await model(config, run, snap.files, signal)
    reason = 'Invalid or out-of-scope edits. Entire draft rejected.'
    const output = validateDraft(answer, snap)
    reason = 'Source moved or became unavailable. Prepare again.'
    await unchanged(call, repo, snap.base, config.demo)
    await guard((t, r) => transition(t, r, 'review', 'Draft ready for human review', output))
  } catch {
    await db.tx(async (t) => {
      await lock(t, repo.id)
      const r = await read(t, repo.id, run.id)
      if (r.state === 'running' && r.revision === run.revision)
        await transition(
          t,
          r,
          'paused',
          signal.aborted || r.held ? 'Execution interrupted or permission changed' : reason,
        )
    })
  } finally {
    clearInterval(timer)
  }
}
