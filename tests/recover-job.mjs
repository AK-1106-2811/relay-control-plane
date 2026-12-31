// Only run on the synthetic database restored by checks.yml.
import assert from 'node:assert/strict'
import { connect } from '../server/db.js'
import { runOne, settle } from '../server/worker.js'

const url = process.env.RELAY_RECOVERY_DB
if (
  url !== 'postgresql://postgres:relaytest@localhost/relay_restore' ||
  process.env.GITHUB_ACTIONS !== 'true'
)
  throw Error('Expected the disposable GitHub Actions restore.')
const db = await connect(url)
try {
  const [repo, ...others] = await db.all('select * from repos')
  assert.equal(others.length, 0)
  assert.equal(repo.name, 'local/test')
  const [job] = await db.all("select * from jobs where repo=$1 and target='sync'", [repo.id])
  assert.ok(job.owner)
  assert.equal(Number(job.revision), 300)
  let reads = 0
  const fakeGitHub =
    async () =>
    async (path, method = 'GET') => {
      assert.equal(method, 'GET')
      assert.match(path, /^\/pulls\?/)
      if (++reads === 1) {
        // A late completion from the previous owner cannot discard recovered work.
        await settle(db, job)
        const active = await db.one('select owner from jobs where repo=$1', [repo.id])
        assert.ok(active.owner && active.owner !== job.owner)
      }
      return []
    }
  assert.equal(await runOne(db, fakeGitHub), false)
  await db.all("update jobs set until_time=now()-interval '1 minute' where repo=$1", [repo.id])
  assert.equal(await runOne(db, fakeGitHub), true)
  assert.equal(reads, 2)
  assert.equal(await db.one('select * from jobs'), undefined)
  assert.ok((await db.one('select synced from repos where id=$1', [repo.id])).synced)
  assert.equal((await db.all('select * from leases')).length, 1)
  console.log('Restored job reclaimed after expiry. Stale owner ignored and reservation preserved.')
} finally {
  await db.close()
}
