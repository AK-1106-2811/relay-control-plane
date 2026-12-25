// Scripted developer workflows. No provider, GitHub account or external database.
import assert from 'node:assert/strict'
import { connect, enqueue } from '../server/db.js'
import { attest, provider, setVerifier } from '../server/core.js'
import { reserve, addAgent } from '../server/leases.js'
import { submit } from '../server/runs.js'
import { runOne } from '../server/worker.js'

const size = Number(process.argv.slice(2).find((arg) => arg !== '--strict') || 12)
assert(Number.isInteger(size) && size >= 2 && size <= 30)
Object.assign(process.env, {
  MODEL_URL: 'https://example.invalid/test',
  MODEL_NAME: 'fixture',
  MODEL_KEY: 'unused',
  BILLING_MODE: 'self-hosted',
  DAILY_MODEL_CALLS: '1000',
  MAX_CONTEXT_BYTES: '160000',
})
const db = await connect()
try {
  const id = '42',
    ref = { id: 42 },
    prs = [],
    files = [],
    agents = []
  let counters
  const reset = () => (counters = { refreshes: 0, github: 0, model: 0, inputBytes: 0 })
  const report = (name, rows) =>
    console.log(
      JSON.stringify({
        name,
        ...counters,
        verified: rows.filter((r) => r.status === 'Verified').length,
        confirmable: rows.filter((r) => r.detail.signable).length,
      }),
    )
  await db.all(
    "insert into repos(id,name,installation,verifier) values('42','fixture/team','66','core')",
  )
  const readyOnly = !process.argv.includes('--strict')
  for (let n = 1; n <= size + 1; n++) {
    const agent = await addAgent(db, id, { name: 'Worker ' + n })
    agents.push(agent.id)
    const filename = 'src/feature' + n + '.js'
    const { lease } = await db.tx((t) =>
      reserve(t, id, { agent: agent.id, issue: n, paths: [filename] }),
    )
    files.push({
      filename,
      patch: '@@ -0,0 +1 @@\n+export const value = ' + n,
      status: 'added',
      additions: 1,
      deletions: 0,
    })
    prs.push({
      number: n,
      state: 'open',
      draft: n > size,
      changed_files: 1,
      user: { id: n },
      title: 'Feature ' + n,
      body: 'Fixes #' + n,
      head: { repo: ref, ref: lease.branch, sha: String(n).padStart(40, '0') },
      base: { repo: ref, ref: 'main', sha: 'base' },
    })
  }
  const client = async () => async (path, method) => {
    counters.github++
    if (method === 'POST' || method === 'PATCH') return { id: counters.github }
    if (path.startsWith('/pulls?')) return prs
    const n = Number(path.split('/')[2])
    if (path.startsWith('/issues/')) return { number: n, state: 'open', title: 'task ' + n }
    if (path.startsWith('/pulls/')) return path.includes('/files?') ? [files[n - 1]] : prs[n - 1]
    throw Error(path)
  }
  const model = async (input) => {
    counters.model++
    counters.inputBytes += Buffer.byteLength(JSON.stringify(input))
    return {
      spec: 'pass',
      reason: 'Fixture only',
      peers: input.peers.map((p) => ({
        number: p.number,
        relation: 'independent',
        evidence: 'Fixture',
      })),
    }
  }
  async function sync() {
    counters.refreshes++
    if (!(await db.one('select 1 from jobs'))) await enqueue(db, id)
    await db.all('update jobs set due=now()')
    assert.equal(await runOne(db, client, model), true)
    assert.equal(await db.one('select error from jobs'), undefined)
    return db.all('select * from pulls order by num')
  }
  const configure = (verifier) =>
    db.tx((t) => setVerifier(t, id, { verifier, providerId: provider().id, readyOnly }, 'fixture'))
  function edit(n, value) {
    prs[n - 1].head.sha = String(10000 + n * 100 + value).padStart(40, '0')
    files[n - 1].patch = '@@ -0,0 +1 @@\n+export const value = ' + value
  }
  console.log(JSON.stringify({ size, readyOnly, simulated: true }))
  await configure('core')
  reset()
  let rows = await sync()
  reset()
  for (let i = 0; i < size; i++) {
    const sign = () =>
      db.tx((t) =>
        attest(
          t,
          id,
          i + 1,
          { digest: rows[i].detail.digest, note: 'Fixture reviews feature ' + (i + 1) },
          'tester',
          { userId: '99' },
        ),
      )
    await sign()
  }
  rows = await sync()
  assert.equal(rows.filter((r) => r.status === 'Verified').length, size)
  report('approvals', rows)
  reset()
  edit(size + 1, 51)
  rows = await sync()
  assert.equal(rows.filter((r) => r.status === 'Verified').length, readyOnly ? size : 0)
  report('draft edit', rows)
  delete files[size].patch
  reset()
  rows = await sync()
  assert.equal(rows.filter((r) => r.status === 'Verified').length, readyOnly ? size : 0)
  assert.equal(rows[size].status, 'Blocked')
  report('incomplete draft', rows)
  edit(size + 1, 52)
  await configure('model')
  reset()
  await sync()
  reset()
  for (const value of [53, 54, 55]) {
    edit(size + 1, value)
    rows = await sync()
  }
  report('three draft pushes', rows)
  assert.equal(counters.model, readyOnly ? 0 : 3 * size)
  reset()
  prs[size].draft = false
  rows = await sync()
  report('mark ready', rows)
  const holds = await db.all('select num,reason from holds')
  console.log(JSON.stringify({ holds }))
  assert.equal(holds.length, 0)
  assert.equal(rows.filter((r) => r.status === 'Verified').length, size + 1)
  reset()
  edit(size + 1, 1)
  rows = await sync()
  assert.equal(rows[0].status, 'Overlap')
  assert.equal(rows[size].status, 'Overlap')
  report('duplicate ready edit', rows)
  const input = {
    issue: 100,
    paths: ['cart.js'],
    goal: 'Add coupon',
    plan: 'Apply one coupon',
    outcome: 'Single discount',
  }
  for (let i = 0; i < 2; i++)
    await db.tx((t) => submit(t, id, agents[0], input, null, { label: 'fixture' }))
  const sameRequestTwice = Number((await db.one('select count(*) as n from controlled_runs')).n)
  assert.equal(sameRequestTwice, 1)
  console.log(JSON.stringify({ sameRequestTwice }))
} finally {
  await db.close()
}
