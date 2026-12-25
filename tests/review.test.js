import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { connect, enqueue } from './database.js'
import { register } from '../server/github.js'
import { addAgent, reserve } from '../server/leases.js'
import { runOne } from '../server/worker.js'
import { preflight, audit } from '../server/verify.js'
import { provider } from '../server/core.js'
import { usage } from '../server/meter.js'
import { prepare, plan, loadPatch, review } from '../server/review.js'

let db
const heartbeat = async () => {}
const file = (filename, text = 'ok') => ({
  filename,
  patch: '@@ -0,0 +1 @@\n+' + text,
  status: 'added',
  additions: 1,
  deletions: 0,
})
function make(n, text = 'ok') {
  const filename = 'feature-' + n + '/test.js'
  return prepare({
    pr: {
      number: n,
      body: 'Fixes #' + n,
      title: 'PR ' + n,
      changed_files: 1,
      head: { repo: { id: 5 }, sha: 'sha' + n },
      base: { repo: { id: 5 }, sha: 'base', ref: 'main' },
    },
    issue: { number: n, body: 'Add a feature', state: 'open' },
    lease: { issue: n, paths: [filename] },
    files: [file(filename, text)],
    complete: true,
    pathsKnown: true,
    authorized: true,
  })
}
function result({ peers }) {
  return {
    spec: 'pass',
    reason: 'Matches this requirement.',
    peers: peers.map((p) => ({ number: p.number, relation: 'independent', evidence: 'Independent' })),
  }
}
before(async () => {
  db = await connect()
  await db.all("insert into repos(id,name) values ('5','demo/one'),('6','demo/two')")
})
after(async () => {
  await db?.close()
})

test('token totals use provider metadata once per completed review, with explicit missing coverage', async (t) => {
  for (const [key, value] of Object.entries({
    MODEL_URL: 'https://example.invalid/chat',
    MODEL_KEY: 'fixture',
    MODEL_NAME: 'fixture',
  })) {
    const old = process.env[key]
    t.after(() => {
      if (old === undefined) delete process.env[key]
      else process.env[key] = old
    })
    process.env[key] = value
  }
  await db.all("insert into repos(id,name,verifier,provider_id) values('90','team/meter','model',$1)", [
    provider().id,
  ])
  const counts = [
    { prompt_tokens: 200, completion_tokens: 10 },
    undefined,
    { prompt_tokens: -1, completion_tokens: 3 },
    { prompt_tokens: 12, completion_tokens: 4 },
  ]
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      usage: counts.shift(),
      choices: [
        {
          message: {
            content: JSON.stringify({
              spec: 'pass',
              reason: 'Fine',
              peers: [],
              usage: { prompt_tokens: 999 },
            }),
          },
        },
      ],
    }),
  )
  for (const n of [1, 1, 2, 3, 4]) await audit(db, '90', { target: n, peers: [] })
  const total = await usage(db, { id: '90' })
  assert.equal(total.calls, 4)
  assert.equal(total.days[0].measured, 2)
  assert.equal(+total.days[0].input_tokens, 212)
  assert.equal(+total.days[0].output_tokens, 14)
})

test('an oversized PR cannot spend the next PR’s byte budget, even in reversed order', async (t) => {
  t.after(() => delete process.env.MAX_CONTEXT_BYTES)
  process.env.MAX_CONTEXT_BYTES = '1000'
  const tiny = make(1)
  const giant = make(2)
  for (const entry of [giant, tiny, tiny, giant]) {
    Object.assign(
      entry,
      await loadPatch(
        async () => [file(entry.files[0].filename, entry === giant ? 'a'.repeat(1200) : 'ok')],
        entry.pr,
        heartbeat,
      ),
    )
    prepare(entry)
  }
  assert.equal(giant.complete, false)
  assert.equal(giant.files[0].patch, undefined)
  assert.equal(tiny.complete, true)
  assert.equal(preflight(tiny, [tiny, giant]), undefined)
  assert.match(preflight(giant, [tiny, giant]), /byte limit/)
  const outcome = await review(
    db,
    '5',
    plan(tiny, [giant]),
    (input) => {
      assert.deepEqual(input.peers, [])
      return result(input)
    },
    heartbeat,
  )
  assert.equal(outcome.status, 'Needs review')
  assert.match(outcome.reason, /#2/)
})

test('500-file limit retains paged filenames, never trusts truncated or uncertain paths', async () => {
  let calls = 0,
    beats = 0
  const many = await loadPatch(
    async () => {
      const start = calls++ * 100
      return Array.from({ length: start === 500 ? 1 : 100 }, (_, i) => file('docs/' + (start + i)))
    },
    { number: 12, changed_files: 501 },
    async () => beats++,
  )
  assert.equal(beats, 5)
  assert.equal(many.pathsKnown, true)
  assert.equal(many.complete, false)
  assert.equal(many.files.length, 501)
  assert.equal(
    many.files.some((f) => f.patch !== undefined),
    false,
  )
  const lost = await loadPatch(async () => [file('one')], { number: 13, changed_files: 2 }, heartbeat)
  assert.equal(lost.pathsKnown, false)
  const rename = await loadPatch(
    async () => [{ ...file('new'), status: 'renamed' }],
    { number: 14, changed_files: 1 },
    heartbeat,
  )
  assert.equal(rename.pathsKnown, false)
  const huge = await loadPatch(
    () => assert.fail('unbounded fetch'),
    { number: 15, changed_files: 9000 },
    heartbeat,
  )
  assert.equal(huge.pathsKnown, false)
})

test('aggregate above budget is split by UTF-8 bytes without losing an early conflict', async (t) => {
  t.after(() => delete process.env.MAX_CONTEXT_BYTES)
  process.env.MAX_CONTEXT_BYTES = '1350'
  const x = make(20, '€'.repeat(100))
  const peers = [21, 22, 23, 24].map((n) => make(n, '🎁'.repeat(85)))
  const seen = []
  const check = async (input) => {
    assert.ok(Buffer.byteLength(JSON.stringify(input)) <= 1350)
    seen.push(...input.peers.map((p) => p.number))
    const r = result(input)
    if (r.peers[0].number === 21) r.peers[0].relation = 'contradiction'
    return r
  }
  const out = await review(db, '5', plan(x, peers), check, heartbeat)
  assert.ok(out.batches > 1)
  assert.deepEqual(seen, [21, 22, 23, 24])
  assert.equal(out.status, 'Overlap')
  assert.equal(out.conflicts[0].number, 21)
  const changed = await review(
    db,
    '5',
    plan(x, [...peers.slice(0, 3), make(24, 'edit')]),
    check,
    heartbeat,
  )
  assert.equal(changed.status, 'Overlap')
  assert.equal(changed.reused, 3)
  assert.deepEqual(seen, [21, 22, 23, 24, 24])
  const closed = await review(db, '5', plan(x, peers.slice(1, 3)), check, heartbeat)
  assert.equal(closed.status, 'Verified')
  assert.equal(closed.batches, 0)
})

test('25 open PRs reuse 552 of 600 comparisons after one edit, with independent tenant caches', async (t) => {
  t.after(() => delete process.env.DAILY_MODEL_CALLS)
  process.env.DAILY_MODEL_CALLS = '150'
  const all = Array.from({ length: 25 }, (_, i) => make(100 + i))
  let sent = 0,
    calls = 0
  const model = async (input) => {
    calls++
    sent += input.peers.length
    return result(input)
  }
  async function run() {
    calls = sent = 0
    for (const x of all) {
      const out = await review(
        db,
        '5',
        plan(
          x,
          all.filter((p) => p !== x),
        ),
        model,
        heartbeat,
      )
      assert.equal(out.status, 'Verified')
    }
    return [calls, sent]
  }
  assert.deepEqual(await run(), [25, 600])
  assert.deepEqual(await run(), [0, 0])
  all[0] = make(100, 'revised')
  assert.deepEqual(await run(), [25, 48])
  const another = await review(db, '6', plan(all[0], all.slice(1)), model, heartbeat)
  assert.equal(another.reused, 0)
  all[1].pr.base.sha = 'new-base'
  prepare(all[1])
  assert.deepEqual(await run(), [25, 48])
  all[2].issue.body = 'new requirement'
  prepare(all[2])
  assert.deepEqual(await run(), [25, 48])
})

test('a failed later batch never produces a green verdict or cached partial success', async (t) => {
  t.after(() => delete process.env.MAX_CONTEXT_BYTES)
  process.env.MAX_CONTEXT_BYTES = '1150'
  const target = make(44, 'x'.repeat(250))
  const peers = [45, 46].map((n) => make(n, 'a'.repeat(300)))
  const scope = plan(target, peers)
  let calls = 0
  await assert.rejects(
    review(
      db,
      '6',
      scope,
      async (input) => {
        if (++calls === 2) throw Error('provider failed')
        return result(input)
      },
      heartbeat,
    ),
    /provider failed/,
  )
  assert.equal(
    await db.one('select 1 from reviews where repo=$1 and digest=$2', ['6', scope.key]),
    undefined,
  )
  const out = await review(
    db,
    '6',
    scope,
    async (input) => ({ ...result(input), spec: 'fail' }),
    heartbeat,
  )
  assert.equal(out.status, 'Spec drift')
})
test('worker isolates oversized pairs, checks remaining peers and invalidates a stale queue result', async (t) => {
  t.after(() => delete process.env.MAX_CONTEXT_BYTES)
  process.env.MAX_CONTEXT_BYTES = '1500'
  const id = '77',
    prs = [],
    files = [],
    checks = []
  await register(db, { id, installation: '7', name: 'demo/scoped', branch: 'main' })
  for (const i of [0, 1, 2]) {
    const a = await addAgent(db, id, { name: 'A' + i })
    const x = make(i + 1)
    const { lease } = await db.tx((tx) => reserve(tx, id, { issue: i + 1, paths: x.lease.paths }, a.id))
    prs.push({ ...x.pr, state: 'open', draft: false, head: { ...x.pr.head, ref: lease.branch } })
    files.push(file(x.files[0].filename, 'x'.repeat(i === 2 ? 30 : 800)))
  }
  const client = async () => async (path, method, data) => {
    if (path.startsWith('/pulls?')) return prs
    const i = Number(path.split('/')[2]) - 1
    if (path.startsWith('/issues/')) return { state: 'open', number: i + 1, title: 'example' }
    if (path.startsWith('/pulls/')) return path.includes('/files?') ? [files[i]] : prs[i]
    if (path.startsWith('/compare/')) return { files: [files[2]] }
    if (path === '/check-runs') return { id: checks.push(data) }
    if (method === 'PATCH') return Object.assign(checks[i], data)
    throw Error(path)
  }
  const seen = []
  const model = async (input) => {
    assert.ok(Buffer.byteLength(JSON.stringify(input)) <= 1500)
    seen.push([input.target.number, ...input.peers.map((p) => p.number)])
    return result(input)
  }
  const run = async (group = false) => {
    await enqueue(db, id, group ? 'group' : 'sync', group ? { base_sha: 'base', head_sha: 'group' } : {})
    await db.all('update jobs set due=now() where repo=$1', [id])
    await runOne(db, client, model)
    assert.equal(await db.one('select 1 from jobs where repo=$1', [id]), undefined)
    return (await db.all('select status from pulls where repo=$1 order by num', [id])).map(
      (r) => r.status,
    )
  }
  assert.deepEqual(await run(), ['Needs review', 'Needs review', 'Verified'])
  assert.deepEqual(
    checks.map((c) => c.conclusion),
    ['failure', 'failure', 'success'],
  )
  assert.deepEqual(seen, [
    [1, 3],
    [2, 3],
    [3, 1],
    [3, 2],
  ])
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'success')
  assert.equal(seen.length, 4)
  files[1].patch = undefined
  prs[1].head.sha = 'binary'
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'failure')
  assert.deepEqual(await run(), ['Needs review', 'Needs review', 'Needs review'])
  assert.match(checks.at(-1).output.summary, /#2/)
  files[1] = file(files[1].filename, 'small')
  prs[1].head.sha = 'resolved'
  assert.deepEqual(await run(), ['Verified', 'Verified', 'Verified'])
})

test('a missing patch cannot hide a known scope violation or an unrelated pair conflict', async () => {
  const target = make(250)
  const opaque = make(251)
  opaque.files[0].filename = 'outside.png'
  delete opaque.files[0].patch
  opaque.complete = false
  opaque.problem = 'Binary file'
  prepare(opaque)
  assert.match(preflight(opaque, [target, opaque]), /Outside leased scope/)
  const visible = make(252)
  const out = await review(
    db,
    '6',
    plan(target, [opaque, visible]),
    async (input) => {
      assert.deepEqual(
        input.peers.map((p) => p.number),
        [252],
      )
      const verdict = result(input)
      verdict.peers[0].relation = 'duplicate'
      return verdict
    },
    heartbeat,
  )
  assert.equal(out.status, 'Overlap')
  assert.equal(out.conflicts[0].number, 252)
  assert.match(out.reason, /#251/)
})
