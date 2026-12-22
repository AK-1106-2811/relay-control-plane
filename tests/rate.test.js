import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { connect } from './database.js'
import { application } from '../server/app.js'
import { RequestStore } from '../server/rate.js'
import { maintain } from '../server/worker.js'

test('two API instances share request windows and expire old counters', async (t) => {
  const db = await connect()
  const servers = [application(db, false), application(db, false)].map((app) =>
    app.listen(0, '127.0.0.1'),
  )
  t.after(async () => {
    for (const server of servers) server.close()
    await db.close()
  })
  await Promise.all(servers.map((s) => once(s, 'listening')))
  const get = (i) => fetch('http://127.0.0.1:' + servers[i].address().port + '/api/me')
  const first = await get(0)
  assert.equal(first.status, 401)
  assert.equal(first.headers.get('ratelimit-remaining'), '299')
  await db.all('update request_windows set hits=299')
  const responses = await Promise.all([get(0), get(1)])
  assert.deepEqual(responses.map((r) => r.status).sort(), [401, 429])
  assert.ok(Number(responses.find((r) => r.status === 429).headers.get('retry-after')) > 0)
  assert.equal((await db.one('select hits from request_windows')).hits, 301)
  const other = new RequestStore(db, 'billing')
  other.init({ windowMs: 60000 })
  assert.equal((await other.increment('127.0.0.1')).totalHits, 1)
  await db.all("update request_windows set expires=now()-interval '1 second'")
  assert.equal((await get(1)).headers.get('ratelimit-remaining'), '299')
  await maintain(db)
  const rows = await db.all('select * from request_windows')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].hits, 1)
  assert.ok(!rows[0].bucket.includes('127.0.0.1'))
})
