import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { connect } from './database.js'
import { application } from '../server/app.js'
import { addAgent, promoteDue } from '../server/leases.js'
import { snapshotFiles, validateDraft, managedMatch, runtime, patch } from '../server/drafts.js'

const assignment = {
  issue: 810,
  goal: 'Fix cart total',
  plan: 'Adjust the total once',
  outcome: 'Return 90 for 100',
  paths: ['src/cart.js'],
}
async function setup(t, model) {
  const db = await connect()
  await db.all("insert into repos(id,name) values ('demo','sample')")
  const blue = await addAgent(db, 'demo', { name: 'Blue' })
  const gold = await addAgent(db, 'demo', { name: 'Gold' })
  const server = application(db, true, undefined, null, undefined, model).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await db.close()
  })
  async function api(path, body, status = 200, key) {
    const response = await fetch(
      'http://127.0.0.1:' + server.address().port + (key ? '/v1' : '/api/repos/demo') + path,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          'content-type': 'application/json',
          ...(key ? { authorization: 'Bearer ' + key } : {}),
        },
        body: JSON.stringify(body),
      },
    )
    const value = await response.json()
    assert.equal(response.status, status, path + ' ' + JSON.stringify(value))
    return value
  }
  const row = (id) => db.one('select * from controlled_runs where id=$1', [id])
  async function act(id, action, extra = {}, status = 200) {
    return api('/runs/' + id + '/' + action, { revision: (await row(id)).revision, ...extra }, status)
  }
  async function until(id, state) {
    for (let i = 0; i < 80; i++) {
      const r = await row(id)
      if (r.state === state) return r
      await wait(25)
    }
    assert.fail(JSON.stringify(await row(id)))
  }
  return { db, blue, gold, api, act, row, until }
}
test('concurrent identical requests reuse one active assignment, preserving agent and plan boundaries', async (t) => {
  const { api, blue, gold, act } = await setup(t)
  const task = { ...assignment, paths: ['a.js', 'b.js'] }
  const submit = (agent = blue, body = task) => api('/runs', body, 200, agent.key)
  const replies = await Promise.all([submit(), submit(blue, { ...task, paths: ['b.js', 'a.js'] })])
  const { id } = replies[0]
  assert.equal(replies[1].id, id)
  assert.equal(replies.filter((r) => r.reused).length, 1)
  assert.notEqual((await submit(gold)).id, id)
  assert.notEqual((await submit(blue, { ...task, plan: 'Use a different method' })).id, id)
  await act(id, 'approve')
  assert.deepEqual(await submit(), { id, state: 'ready', reused: true })
  await act(id, 'stop', { reason: 'Task superseded' })
  assert.notEqual((await submit()).id, id)
})
test('intent, admin approval, exclusive reservation, managed-only policy and isolated review', async (t) => {
  const { db, blue, gold, api, act, row, until } = await setup(t)
  await api('/runs/policy', { enabled: true })
  await api('/leases', { issue: 5, paths: ['a.js'] }, 423, blue.key)
  await api('/runs', { ...assignment, goal: '' }, 400, blue.key)
  await api('/runs', { ...assignment, paths: ['.env'] }, 400, blue.key)
  const { id } = await api('/runs', assignment, 200, blue.key)
  const other = await api('/runs', { ...assignment, agent: gold.id, issue: 811 })
  await api('/runs/' + id, undefined, 404, gold.key)
  await api('/runs/' + id + '/approve', { revision: 1 }, 404, blue.key)
  await act(id, 'start', { base: 'demo' }, 409)
  await act(id, 'approve')
  assert.match((await act(other.id, 'approve')).blocked, /Blue/)
  const r = await row(id)
  const lease = await db.one('select * from leases where id=$1', [r.lease])
  await api('/leases/' + r.lease + '/check', { branch: lease.branch, paths: r.paths }, 423, blue.key)
  await api('/leases/' + r.lease + '/release', {}, 404, blue.key)
  await act(id, 'pause', { reason: 'review the task' })
  await act(id, 'start', { base: 'demo' }, 409)
  await act(id, 'resume')
  const { base } = await act(id, 'prepare')
  await act(id, 'start', { base }, 202)
  await until(id, 'review')
  assert.equal(JSON.stringify(await api('')).includes('Simulated draft'), false)
  const { draft } = await act(id, 'inspect')
  assert.equal(draft.length, 1)
  assert.match((await act(id, 'export')).patch, /\+export const/)
  await act(id, 'stop', { reason: 'superseded' })
  assert.equal((await row(id)).draft, null)
  await act(other.id, 'approve')
  assert.equal((await row(other.id)).state, 'ready')
  await db.all("update leases set expires=now()-interval '1 second'")
  await promoteDue(db)
  assert.equal((await row(other.id)).state, 'expired')
})
test('pause wins over a late response, stale decisions fail, invalid batches leave no partial edits', async (t) => {
  let finish, signal
  const { blue, api, act, row, until } = await setup(t, async (c, r, f, s) => {
    signal = s
    return new Promise((resolve) => {
      finish = resolve
    })
  })
  const { id } = await api('/runs', assignment, 200, blue.key)
  await act(id, 'approve')
  await act(id, 'prepare')
  await act(id, 'start', { base: 'demo' }, 202)
  for (let i = 0; i < 60 && !finish; i++) await wait(20)
  assert.ok(finish)
  await act(id, 'pause', { reason: 'Change of plan' })
  assert.ok(signal.aborted)
  finish({ edits: [{ path: 'src/cart.js', content: 'late' }] })
  await wait(100)
  assert.equal((await row(id)).draft, null)
  await act(id, 'resume', { revision: 1 }, 409)
  await act(id, 'resume')
  finish = null
  await act(id, 'prepare')
  await act(id, 'start', { base: 'demo' }, 202)
  for (let i = 0; i < 60 && !finish; i++) await wait(20)
  finish({
    edits: [
      { path: 'src/cart.js', content: 'ok' },
      { path: 'outside.js', content: 'wrong' },
    ],
  })
  const paused = await until(id, 'paused')
  assert.match(paused.reason, /rejected/)
  assert.equal(paused.draft, null)
  await api('/agents/' + blue.id + '/revoke', {})
  await act(id, 'resume', {}, 423)
})
test('live-shaped GitHub file selection and exact approved repository tree', async () => {
  const base = 'a'.repeat(40),
    head = 'b'.repeat(40)
  const file = (content) => ({
    path: 'src/cart.js',
    type: 'blob',
    mode: '100644',
    size: content.length,
    sha: createHash('sha1')
      .update('blob ' + content.length + '\0' + content)
      .digest('hex'),
  })
  let files = [file('old')]
  const call = async (path) => {
    if (path === '/branches/main') return { name: 'main', commit: { sha: base } }
    if (path === '/issues/810') return { state: 'open', number: 810 }
    if (path.startsWith('/git/commits/')) return { sha: path.slice(-40), tree: { sha: base } }
    if (path.startsWith('/git/trees/')) return { tree: files, truncated: false }
    if (path === '/git/blobs/' + file('old').sha) return { content: 'b2xk', encoding: 'base64' }
    throw Error(path)
  }
  const snap = await snapshotFiles(call, { branch: 'main' }, assignment, false)
  const { expected, draft } = validateDraft({ edits: [{ path: 'src/cart.js', content: 'new' }] }, snap)
  assert.match(patch(draft), /No newline/)
  const match = () =>
    managedMatch(
      call,
      { base: { sha: base }, head: { sha: head } },
      { run_state: 'exported', expected, base },
    )
  assert.equal(await match(), false)
  files = [file('new')]
  assert.equal(await match(), true)
  files.push({ ...file('extra'), path: 'other.js' })
  assert.equal(await match(), false)
  files = [{ ...file('old'), mode: '120000' }]
  await assert.rejects(snapshotFiles(call, { branch: 'main' }, assignment, false))
  assert.equal(runtime('1', false, {}), null)
})

test('restart recovery, competing approvals, a project freeze and audit reasons', async (t) => {
  const { db, blue, gold, api, act, row } = await setup(t)
  const first = await api('/runs', assignment, 200, blue.key)
  const second = await api('/runs', { ...assignment, issue: 812 }, 200, gold.key)
  const decisions = await Promise.all([act(first.id, 'approve'), act(second.id, 'approve')])
  assert.equal(decisions.filter((d) => d.ok).length, 1)
  const id = decisions[0].ok ? first.id : second.id
  await act(id, 'start', { base: 'demo' }, 409)
  await db.all(
    "update controlled_runs set state='running',updated=now()-interval '3 minutes' where id=$1",
    [id],
  )
  await promoteDue(db)
  assert.match((await row(id)).reason, /Interrupted/)
  await act(id, 'resume')
  await db.all("update controlled_runs set state='running' where id=$1", [id])
  await api('/settings', { ttl: 30, paused: true })
  assert.equal((await row(id)).state, 'paused')
  await act(id, 'resume', {}, 423)
  await act(id, 'stop', { reason: 'Release after incident' })
  assert.ok(
    await db.one("select 1 from events where kind='run' and message like '%Release after incident%'"),
  )
})
test('coding provider only receives declared inputs and selected files', async (t) => {
  const { generate } = await import('../server/drafts.js')
  const config = runtime('7', false, {
    MODE: 'live',
    RUN_MODEL_NAME: 'example',
    RUN_MODEL_URL: 'https://example.invalid/chat',
    RUN_MODEL_KEY: 'test-only',
    RUN_REPOSITORIES: '7',
  })
  const files = [{ path: 'src/cart.js', content: 'first' }]
  const result = { edits: [{ path: 'src/cart.js', content: 'second' }] }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, config.url)
    assert.equal(options.redirect, 'error')
    const body = JSON.parse(options.body)
    const { goal, plan, outcome } = assignment
    assert.deepEqual(JSON.parse(body.messages[1].content), { goal, plan, outcome, files })
    assert.equal(body.tools, undefined)
    return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] })
  })
  assert.deepEqual(
    await generate(config, { ...assignment, actor: 'private' }, files, new AbortController().signal),
    result,
  )
})
test('Git applies an approved patch with exact newline handling in a disposable directory', async (t) => {
  const { mkdtemp, writeFile, readFile, unlink, rmdir } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { spawnSync } = await import('node:child_process')
  const dir = await mkdtemp(join(tmpdir(), 'relay-run-'))
  const changes = [
    { path: 'one.js', before: 'one\n', after: 'two\n' },
    { path: 'two.js', before: 'a', after: 'b' },
    { path: 'empty.md', before: '', after: 'new\n' },
  ]
  t.after(async () => {
    for (const f of changes) await unlink(join(dir, f.path))
    await rmdir(dir)
  })
  for (const f of changes) await writeFile(join(dir, f.path), f.before)
  const result = spawnSync('git', ['-c', 'core.autocrlf=false', 'apply', '-'], {
    cwd: dir,
    input: patch(changes),
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  for (const f of changes) assert.equal(await readFile(join(dir, f.path), 'utf8'), f.after)
})

test('self-hosted workflow with simulated GitHub and provider binds a PR to exported content', async (t) => {
  const { hash, enqueue } = await import('../server/db.js')
  const { runOne } = await import('../server/worker.js')
  const db = await connect()
  const settings = {
    MODE: 'live',
    RUN_REPOSITORIES: '71',
    RUN_MODEL_NAME: 'fixture',
    RUN_MODEL_URL: 'https://example.invalid/chat',
    RUN_MODEL_KEY: 'fake',
    BILLING_MODE: 'self-hosted',
    RELAY_PUBLIC_FREE: 'false',
  }
  const previous = { ...process.env }
  Object.assign(process.env, settings)
  t.after(async () => {
    for (const key of Object.keys(settings)) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
    await db.close()
  })
  const repo = { id: '71', installation: '24', name: 'team/shop', branch: 'main' }
  await db.all(
    "insert into repos(id,name,installation,verifier,mixed) values ('71','team/shop','24','core',true)",
  )
  await db.all("insert into sessions(id,profile,expires) values($1,$2,now()+interval '10 minutes')", [
    hash('run-session'),
    JSON.stringify({ repos: [repo], userId: '3', login: 'maintainer' }),
  ])
  const agent = await addAgent(db, '71', { name: 'Worker' })
  const base = '1'.repeat(40),
    head = '2'.repeat(40)
  const blob = (txt) =>
    createHash('sha1')
      .update('blob ' + txt.length + '\0' + txt)
      .digest('hex')
  const pr = {
    number: 8,
    state: 'open',
    draft: false,
    changed_files: 1,
    user: { id: 5, login: 'dev' },
    title: 'Update cart',
    body: 'Fixes #810',
    head: { repo: { id: 71 }, sha: head },
    base: { repo: { id: 71 }, sha: base, ref: 'main' },
  }
  const client = async () => async (path) => {
    if (path === '/branches/main') return { name: 'main', commit: { sha: base } }
    if (path === '/issues/810') return { number: 810, state: 'open', title: 'Fix totals' }
    if (path.startsWith('/git/commits/')) return { sha: path.slice(-40), tree: { sha: path.slice(-40) } }
    if (path.startsWith('/git/trees/'))
      return {
        truncated: false,
        tree: [
          {
            path: 'src/cart.js',
            type: 'blob',
            mode: '100644',
            size: 4,
            sha: blob(path.includes(base) ? 'old\n' : path.includes(head) ? 'new\n' : 'bad\n'),
          },
        ],
      }
    if (path === '/git/blobs/' + blob('old\n'))
      return { encoding: 'base64', content: Buffer.from('old\n').toString('base64') }
    if (path.startsWith('/pulls?')) return [pr]
    if (path === '/pulls/8') return pr
    if (path.startsWith('/pulls/8/files'))
      return [
        {
          status: 'modified',
          filename: 'src/cart.js',
          additions: 1,
          deletions: 1,
          patch: '@@ -1 +1 @@\n-old\n+new',
        },
      ]
    if (path.startsWith('/check-runs')) return { id: 10 }
    throw Error(path)
  }
  const server = application(db, false, undefined, null, client, async () => ({
    edits: [{ path: 'src/cart.js', content: 'new\n' }],
  })).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  async function api(path, body) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/repos/71/runs' + path, {
      method: 'POST',
      headers: { cookie: 'sid=run-session', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = await res.json()
    assert.ok(res.ok, JSON.stringify(result))
    return result
  }
  await api('/policy', { enabled: true })
  const { id } = await api('', { ...assignment, agent: agent.id })
  const row = () => db.one('select * from controlled_runs where id=$1', [id])
  const act = async (action, extra = {}) =>
    api('/' + id + '/' + action, { revision: (await row()).revision, ...extra })
  await act('approve')
  await act('prepare')
  await act('start', { base })
  for (let i = 0; i < 80 && (await row()).state === 'running'; i++) await wait(20)
  assert.equal((await row()).state, 'review')
  const lease = (await row()).lease
  pr.head.ref = (await db.one('select branch from leases where id=$1', [lease])).branch
  const check = async () => {
    await enqueue(db, '71')
    await db.all('update jobs set due=now()')
    await runOne(db, client)
    assert.equal(await db.one('select error from jobs'), undefined)
    return db.one('select status,detail from pulls where num=8')
  }
  assert.equal((await check()).status, 'Blocked')
  await act('inspect')
  await act('export')
  assert.equal((await check()).detail.proof, lease)
  pr.head.sha = '3'.repeat(40)
  assert.equal((await check()).status, 'Blocked')
  pr.head.ref = 'ordinary'
  assert.equal((await check()).status, 'Blocked')
})
