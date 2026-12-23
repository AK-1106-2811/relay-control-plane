// Run only against a disposable database. This benchmark creates a unique repository.
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { connect } from '../server/db.js'
import { addAgent, reserve } from '../server/leases.js'
import { ingest, register } from '../server/github.js'
if (
  !/^postgresql:\/\/[^/]+@(localhost|127\.0\.0\.1)(:\d+)?\/relay_ci$/.test(
    process.env.RELAY_TEST_DB || '',
  )
)
  throw Error('Use a disposable local relay_ci database')
const db = await connect(process.env.RELAY_TEST_DB)
const id = String(Date.now())
const total = 300,
  lanes = 20
async function burst(name, fn) {
  const start = performance.now()
  const times = []
  let next = 0
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (next < total) {
        const i = next++
        const before = performance.now()
        await fn(i)
        times.push(performance.now() - before)
      }
    }),
  )
  times.sort((a, b) => a - b)
  console.log(name, {
    total,
    lanes,
    ms: Math.round(performance.now() - start),
    p95ms: Math.round(times[Math.ceil(total * 0.95) - 1]),
  })
}
try {
  await register(db, { id, installation: id, name: 'local/test', branch: 'main' })
  const a = await addAgent(db, id, { name: 'Test' })
  let wins = 0
  await burst('Overlapping leases', async (i) => {
    const r = await db.tx((t) => reserve(t, id, { agent: a.id, issue: i + 1, paths: ['same/'] }))
    if (r.lease) wins++
  })
  assert.equal(wins, 1)
  const event = {
    action: 'synchronize',
    installation: { id },
    repository: { id, full_name: 'local/test', default_branch: 'main' },
  }
  await burst('Webhook intake', (i) => db.tx((t) => ingest(t, 'pull_request', id + '-' + i, event)))
  const jobs = await db.all('select revision from jobs where repo=$1', [id])
  assert.equal(jobs.length, 1)
  assert.equal(Number(jobs[0].revision), total)
  // The disposable backup drill starts with a worker that disappeared
  // while holding the latest queued revision.
  await db.all(
    `update jobs set owner=gen_random_uuid(),until_time=now()+interval '1 hour',
    due=now()-interval '1 second' where repo=$1`,
    [id],
  )
  console.log('Verified one lease and one pending job.')
} finally {
  await db.close()
}
