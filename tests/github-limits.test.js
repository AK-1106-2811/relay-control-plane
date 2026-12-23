import test from 'node:test'
import assert from 'node:assert/strict'
import { connect, enqueue } from './database.js'
import { githubDelay, installationRequests } from '../server/github-limits.js'
import { claim, maintain, runOne, settle } from '../server/worker.js'
import { snapshot } from '../server/leases.js'

test('GitHub delays respect both clocks and distinguish permission errors from secondary limits', async () => {
  const delay = (status, headers = {}, message = '') =>
    githubDelay(Response.json({ message }, { status, headers }), 1000000)
  assert.equal(await delay(403, {}, 'Resource not accessible by integration'), 0)
  assert.equal(await delay(403, {}, 'You have exceeded a secondary rate limit.'), 60)
  assert.equal(await delay(429), 60)
  assert.equal(await delay(429, { 'retry-after': 'invalid' }), 60)
  assert.equal(
    await delay(403, { 'retry-after': '30', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1100' }),
    101,
  )
  assert.equal(
    await delay(429, {
      'retry-after': '130',
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': '1100',
    }),
    131,
  )
  assert.equal(await delay(403, { 'x-ratelimit-remaining': '20', 'x-ratelimit-reset': '1100' }), 0)
  assert.equal(await delay(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '950' }), 60)
})

test('a wait survives new webhooks and restarts, covers sibling jobs and leaves other teams running', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await db.all(
    "insert into repos(id,name,installation) values('1','one/cart','71'),('2','one/pay','71'),('3','other/checkout','72')",
  )
  const due = () => db.all("update jobs set due=now()-interval '1 second'")
  await enqueue(db, '1')
  await due()
  let calls = 0
  const client = async (repo) => async () => {
    calls++
    assert.equal(repo.id, '1')
    await enqueue(db, '1', 'sync', { force: true })
    throw Object.assign(Error('Sensitive response body'), { http: 403, after: 180 })
  }
  assert.equal(await runOne(db, client), true)
  const latest = await db.one('select * from jobs')
  assert.equal(Number(latest.revision), 2)
  assert.equal(latest.payload.force, true)
  assert.equal(latest.owner, null)
  await enqueue(db, '2')
  await enqueue(db, '2', 'group')
  await enqueue(db, '3')
  await due()
  const other = await claim(db)
  assert.equal(other.repo, '3')
  await settle(db, other)
  assert.equal(await runOne(db, client), false)
  assert.equal(calls, 1)
  const report = await snapshot(db, '2')
  assert.ok(report.repo.github_retry_at)
  assert.equal((await snapshot(db, '3')).repo.github_retry_at, null)
  assert.equal(JSON.stringify(report).includes('Sensitive'), false)
  const late = installationRequests(db, { installation: '71' }, () => {
    calls++
  })
  await assert.rejects(late(), (e) => e.limited && e.after > 100)
  assert.equal(calls, 1)
  await db.all("update github_limits set retry_at=now()-interval '1 second'")
  const released = []
  for (let j = await claim(db); j; j = await claim(db)) {
    released.push(j.repo + '/' + j.target)
    await settle(db, j)
  }
  assert.deepEqual(released.sort(), ['1/sync', '2/group', '2/sync'])
  await late()
  assert.equal(calls, 2)
})

test('parallel throttles keep the longest deadline, repeated limits back off and old rows expire', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  const repo = { installation: '5' }
  let start, release
  const first = new Promise((r) => {
    start = r
  })
  const proceed = new Promise((r) => {
    release = r
  })
  const throttle = (seconds) => Object.assign(Error('rate limit'), { http: 429, after: seconds })
  const slow = installationRequests(db, repo, async () => {
    start()
    await proceed
    throw throttle(30)
  })
  const quick = installationRequests(db, repo, async () => {
    throw throttle(180)
  })
  const pending = slow()
  await first
  await assert.rejects(quick(), (e) => e.limited && e.after >= 175)
  release()
  await assert.rejects(pending, (e) => e.limited && e.after >= 170)
  assert.equal((await db.one('select failures from github_limits')).failures, 1)
  const again = installationRequests(db, repo, async () => {
    throw throttle(0)
  })
  for (const floor of [120, 240, 480]) {
    await db.all("update github_limits set retry_at=now()-interval '1 second'")
    await assert.rejects(again(), (e) => e.after >= floor - 3)
  }
  await db.all("update github_limits set retry_at=now()-interval '6 minutes'")
  await maintain(db)
  assert.equal(await db.one('select * from github_limits'), undefined)
  await assert.rejects(
    installationRequests(db, repo, async () => {
      throw Object.assign(Error('Permission'), { http: 403 })
    })(),
    /Permission/,
  )
  assert.equal(await db.one('select * from github_limits'), undefined)
})
