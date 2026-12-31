import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { connect, enqueue } from './database.js'
import { addAgent, reserve } from '../server/leases.js'
import { recoveryTables, recoveryManifest, recoveryDifferences } from '../server/recovery.js'

test('restore inventory covers the schema, stays read-only and detects changed data even at equal row counts', async (t) => {
  const sql = await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8')
  const tables = Array.from(sql.matchAll(/create table if not exists (\w+)/gi), (m) => m[1])
  assert.deepEqual([...recoveryTables].sort(), tables.sort())
  const db = await connect()
  t.after(() => db.close())
  await db.all("insert into repos(id,name,installation) values('5','private/repository','7')")
  const a = await addAgent(db, '5', { name: 'Temporary tester', lifetimeHours: 24 })
  await db.tx((tx) => reserve(tx, '5', { agent: a.id, issue: 808, paths: ['secret-dir/'] }))
  await enqueue(db, '5')
  await db.all(
    "insert into events(repo,kind,message) select '5','test','fixture-'||n from generate_series(1,2050) n",
  )
  const inventory = () => db.tx(recoveryManifest)
  const first = await inventory()
  assert.equal(first.tables.events.count, 2052)
  assert.equal(first.tables.agents.count, 1)
  const json = JSON.stringify(first)
  assert.ok(!json.includes(a.key))
  assert.doesNotMatch(json, /private|repository|Temporary|secret-dir|fixture-/)
  assert.deepEqual(recoveryDifferences(JSON.parse(json), await inventory()), [])
  await assert.rejects(
    db.tx(async (tx) => {
      await recoveryManifest(tx)
      await tx.all("update repos set name='bad'")
    }),
    /read.only/i,
  )
  await db.all('update jobs set revision=revision+1')
  await db.all('update repos set independent_review=true')
  await db.all('update agents set revoked=true,secret=null')
  await db.all("update events set message='modified' where message='fixture-1234'")
  assert.deepEqual(recoveryDifferences(first, await inventory()).sort(), [
    'agents',
    'events',
    'jobs',
    'repos',
  ])
  const saved = await inventory()
  await db.one("select nextval('events_id_seq')")
  assert.deepEqual(recoveryDifferences(saved, await inventory()), ['events_id_seq'])
  await db.all('create index test_agent_name on agents(name)')
  assert.ok(recoveryDifferences(saved, await inventory()).includes('schema'))
  await db.all('create table relay_registration(singleton boolean primary key, encrypted text not null)')
  assert.ok(recoveryDifferences(saved, await inventory()).includes('table list'))
  await db.all('drop table relay_registration')
  await db.all('drop table github_limits')
  await assert.rejects(inventory(), /Incomplete Relay schema/)
})

test('recovery CLI refuses overwrite, reports differences and keeps private fields out of output', async () => {
  const pg = await PGlite.create()
  const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0 })
  const dir = await mkdtemp(join(tmpdir(), 'relay-inventory-'))
  const file = join(dir, 'inventory.json')
  try {
    await pg.exec(await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8'))
    await pg.exec("insert into repos(id,name) values('6','fixture/private-repo')")
    await server.start()
    const env = {
      ...process.env,
      RELAY_RECOVERY_DB: 'postgresql://postgres@' + server.getServerConn() + '/postgres',
    }
    const cli = (op) =>
      promisify(execFile)(process.execPath, ['bin/recovery.js', op, file], { env, timeout: 60000 })
    await cli('record')
    const saved = await readFile(file, 'utf8')
    assert.doesNotMatch(saved, /fixture|private-repo/)
    await assert.rejects(cli('record'), (e) => e.code === 1 && e.stderr.includes('already exists'))
    assert.match((await cli('verify')).stdout, /Inventory matches/)
    await pg.exec("update repos set name='changed/private-repo'")
    await assert.rejects(
      cli('verify'),
      (e) =>
        e.code === 3 && e.stderr.includes('mismatch in repos') && !e.stderr.includes('private-repo'),
    )
    assert.equal(await readFile(file, 'utf8'), saved)
  } finally {
    await server.stop()
    await pg.close()
    await unlink(file).catch((e) => {
      if (e.code !== 'ENOENT') throw e
    })
    await rmdir(dir)
  }
})
