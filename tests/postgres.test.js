import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { connect, enqueue } from '../server/db.js'
import { reserve, addAgent, snapshot } from '../server/leases.js'
import { audit } from '../server/verify.js'
import { claim, settle } from '../server/worker.js'
test('pg connection pool, rollback, job retry, scope arrays and model quota', async () => {
  const embedded = await PGlite.create()
  const server = new PGLiteSocketServer({ db: embedded, host: '127.0.0.1', port: 0 })
  await server.start()
  process.env.DB_POOL = '1'
  let db
  try {
    db = await connect('postgresql://postgres@' + server.getServerConn() + '/postgres')
    await db.all("insert into repos(id,name) values ('5','a/b')")
    const agent = await addAgent(db, '5', { name: 'Verifier test' })
    const input = { agent: agent.id, issue: 42, paths: ['x', 'lib/y'] }
    await assert.rejects(
      db.tx(async (t) => {
        await reserve(t, '5', input)
        throw new Error('abort')
      }),
      /abort/,
    )
    const result = await db.tx((t) => reserve(t, '5', input))
    assert.equal(result.lease.issue, 42)
    assert.deepEqual((await snapshot(db, '5')).leases[0].paths, ['lib/y', 'x'])
    await enqueue(db, '5')
    await db.all('update jobs set due=now()')
    const job = await claim(db)
    await settle(db, job, Error('GitHub HTTP 503'))
    assert.equal((await db.one('select attempts from jobs')).attempts, 1)
    assert.equal(await claim(db), undefined)
    process.env.DAILY_MODEL_CALLS = '1'
    const input1 = { peers: [] }
    const model = async () => ({ spec: 'pass', reason: 'ok', peers: [] })
    await audit(db, '5', input1, model)
    await audit(db, '5', input1, model)
    await assert.rejects(audit(db, '5', { ...input1, target: 'new' }, model), /limit/)
  } finally {
    await db?.close()
    await server.stop()
    await embedded.close()
  }
})
