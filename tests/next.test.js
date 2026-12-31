import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect } from './database.js'
import { application } from '../server/app.js'
import { addAgent, reserve, reserveNext, release } from '../server/leases.js'
import { checkWork, instructions } from '../server/conflicts.js'
import { publish } from '../server/intents.js'

const task = (issue, path, section) => ({
  issue,
  paths: [path],
  section,
  claims: [{ kind: 'symbol', key: section || 'calculate', op: 'change' }],
})
const pricing = task(11, 'pricing.mjs')
const report = task(12, 'report.mjs', 'csv')
const pick = (...tasks) => ({ requestKey: 'batch1', tasks })
async function setup(t) {
  const db = await connect()
  t.after(() => db.close())
  await db.all("insert into repos(id,name) values('a','a'),('b','b')")
  const agents = []
  for (const name of ['one', 'two', 'three']) agents.push(await addAgent(db, 'a', { name }))
  const next = (i, body) => db.tx((tx) => reserveNext(tx, 'a', agents[i].id, body))
  const hold = (i, body) => db.tx((tx) => reserve(tx, 'a', body, agents[i].id))
  return { db, agents, next, hold }
}

test('independent reporting starts while pricing is protected, and retries cannot claim a second task', async (t) => {
  const { db, agents, next, hold } = await setup(t)
  const { lease: busy } = await hold(0, { issue: 1, paths: ['pricing.mjs'] })
  await hold(0, { issue: 2, paths: ['report.mjs'], section: 'summarize' })
  const batch = pick(pricing, report)
  const { lease, intentVersion, alerts } = await next(1, batch)
  assert.equal(lease.issue, 12)
  assert.equal(lease.section, 'csv')
  assert.equal(intentVersion, 1)
  assert.deepEqual(alerts, [])
  const check = (paths) => checkWork(db, agents[1].id, lease.id, { branch: lease.branch, paths })
  assert.deepEqual((await check(['report.mjs'])).alerts, [])
  await assert.rejects(check(['pricing.mjs']), /within the reserved paths/)
  await db.tx((tx) => release(tx, 'a', busy.id, agents[0].id))
  assert.equal((await next(1, batch)).lease.id, lease.id)
  await assert.rejects(next(1, pick(pricing)), /already used/)
  await assert.rejects(next(1, pick({ ...report, claims: pricing.claims })), /Plan changed/)
  await db.tx((tx) => publish(tx, 'a', agents[1].id, lease.id, { claims: [], intentVersion: 1 }))
  await assert.rejects(next(1, batch), /already used/)
  assert.equal((await instructions(db, agents[1].id)).length, 1)
  assert.equal((await next(2, batch)).lease.issue, 11)
})

test('selection respects FIFO, linked files, holds, whole scopes, pauses and managed-only mode', async (t) => {
  const { db, next, hold, agents } = await setup(t)
  await hold(0, { issue: 1, paths: ['lib/'] })
  await hold(1, { issue: 2, paths: ['LIB/a', 'waiting.js'], wait: true })
  await db.all(
    "insert into rules(id,repo,first_path,second_path,origin) values(gen_random_uuid(),'a','lib/b','linked.js','test')",
  )
  await db.all("insert into holds(repo,num,issue,reason) values('a',92,11,'review')")
  const blocked = pick(pricing, task(13, 'linked.js'), task(14, 'waiting.js'), task(1, 'other.js'), {
    ...task(15, 'lib/c'),
    paths: ['lib/c', 'free.js'],
  })
  assert.equal((await next(2, blocked)).action, 'WAIT')
  assert.deepEqual(await instructions(db, agents[2].id), [])
  assert.equal((await db.all('select id from waitlist')).length, 1)
  assert.equal((await next(2, pick(...blocked.tasks, task(16, 'free.js')))).lease.issue, 16)
  await db.all("update leases set expires=now()-interval '1 minute' where issue=1")
  assert.equal((await next(0, pick(task(20, 'waiting.js')))).action, 'WAIT')
  assert.equal((await instructions(db, agents[1].id))[0].action, 'WORK')
  await db.all("update repos set paused=true where id='a'")
  await assert.rejects(next(2, pick(report)), /paused/)
  await db.all("update repos set paused=false, managed_only=true where id='a'")
  await assert.rejects(next(2, pick(report)), /Managed runs only/)
  await assert.rejects(
    db.tx((tx) => reserveNext(tx, 'b', agents[0].id, pick(pricing))),
    /Agent unavailable/,
  )
})

test('batch validation fails closed and simultaneous workers select different tasks', async (t) => {
  const { db, next } = await setup(t)
  for (const bad of [
    pick(),
    pick(report, report),
    pick(pricing, task(22, '../outside')),
    pick({ ...report, paths: ['folder/'] }),
    pick({ ...report, claims: [] }),
    pick({ ...pricing, claims: [...pricing.claims, ...pricing.claims] }),
    pick({ ...pricing, wait: true }),
    { tasks: [pricing] },
    pick(...Array.from({ length: 9 }, (_, i) => task(i + 1, 'x.js'))),
  ]) {
    await assert.rejects(next(0, bad))
  }
  assert.equal((await db.all('select * from leases')).length, 0)
  const results = await Promise.all([next(0, pick(pricing, report)), next(1, pick(pricing, report))])
  assert.deepEqual(results.map((r) => r.lease.issue).sort(), [11, 12])
  assert.equal((await db.all('select * from leases where intent_version=1')).length, 2)
  const retries = await Promise.all([next(0, pick(pricing, report)), next(0, pick(pricing, report))])
  assert.ok(retries.every((r) => r.lease.id === results[0].lease.id))
  await db.all("update leases set expires=now()-interval '1 minute'")
  await assert.rejects(next(0, pick(pricing, report)), /already used/)
})

test('prefer a non-conflicting plan even if the first file is free', async (t) => {
  const { next } = await setup(t)
  await next(0, pick(pricing))
  const selected = await next(1, pick(task(18, 'another.js'), report))
  assert.equal(selected.lease.issue, 12)
  assert.deepEqual(selected.alerts, [])
})

test('CLI and opt-in MCP use the configured plan, stop on conflict and restrict status by owner', async (t) => {
  const { db, agents, next, hold } = await setup(t)
  const { lease: peer } = await next(0, pick(pricing))
  await hold(1, { issue: 30, paths: ['other.js'] })
  const server = application(db, true).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const root = await mkdtemp(join(tmpdir(), 'relay-next-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = join(root, 'tasks.json')
  await writeFile(file, JSON.stringify(pick(pricing, { ...report, claims: pricing.claims })))
  const run = async (args, stdin = '', expected = 0) => {
    const proc = spawn(process.execPath, ['bin/relay.js', ...args], {
      env: {
        ...process.env,
        RELAY_URL: 'http://127.0.0.1:' + server.address().port,
        RELAY_TOKEN: agents[1].key,
        RELAY_TASKS_FILE: file,
        RELAY_REQUIRE_CLEAR_PLAN: '1',
      },
    })
    const done = once(proc, 'close')
    let output = ''
    for (const stream of [proc.stdout, proc.stderr]) stream.on('data', (b) => (output += b))
    proc.stdin.end(stdin)
    assert.equal((await done)[0], expected, output)
    return JSON.parse(output)
  }
  const result = await run(['next', file], '', 3)
  assert.equal(result.alerts.length, 1)
  assert.equal(result.action, 'COORDINATE')
  assert.match(result.instructions, /Plan conflict with #11/)
  const { id, branch } = result.lease
  assert.deepEqual(await run(['status', peer.id]), [])
  assert.deepEqual(
    (await run(['status', id])).map((row) => row.id),
    [id],
  )
  assert.equal((await run(['check', id, branch, 'report.mjs'], '', 3)).allowed, false)
  const response = await run(
    ['mcp'],
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'relay_next', arguments: { file: 'ignored' } },
    }) + '\n',
  )
  const replay = JSON.parse(response.result.content[0].text)
  assert.equal(replay.lease.id, id)
  assert.deepEqual(replay.alerts, result.alerts)
})
