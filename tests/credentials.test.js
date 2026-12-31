import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installationClients } from '../server/github.js'

test('installation clients share renewals, isolate repos, evict after an auth failure and never replay writes', async () => {
  let now = 0,
    issued = 0,
    writes = 0,
    fail = false
  const client = installationClients(
    async () => {
      if (fail) throw Error('Temporary outage')
      return { token: String(++issued), expires_at: new Date(now + 3600000).toISOString() }
    },
    async (value, path, method) => {
      if (method === 'POST') {
        writes++
        throw Object.assign(Error('expired'), { http: 401 })
      }
      return value
    },
    () => now,
  )
  const repo = { name: 'team/project', installation: '4', id: '1' }
  const one = await client(repo),
    two = await client(repo)
  assert.deepEqual(await Promise.all([one('/pulls'), two('/issues')]), ['1', '1'])
  assert.equal(await (await client({ ...repo, id: '2' }))('/pulls'), '2')
  assert.equal(await (await client({ ...repo, installation: '5' }))('/pulls'), '3')
  now += 3300000
  assert.equal(await one('/pulls'), '4')
  await assert.rejects(two('/check-runs', 'POST'), /expired/)
  assert.equal(writes, 1)
  assert.equal(await one('/pulls'), '5')
  client.invalidate(repo)
  fail = true
  await assert.rejects(one('/pulls'), /outage/)
  fail = false
  assert.equal(await two('/pulls'), '6')
})
