import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { application } from '../server/app.js'
import { seed } from '../server/demo.js'
import { connect } from './database.js'
import { addAgent, reserve, release } from '../server/leases.js'
import { recordReview, instructions, resume } from '../server/conflicts.js'
import { publish } from '../server/intents.js'
test('local adapter retries a cold status read but never repeats a write', async (t) => {
  let reads = 0,
    writes = 0
  const server = createServer((req, res) => {
    if (req.method === 'GET') {
      if (++reads === 1) return res.writeHead(503).end('Starting')
      return res.end('[]')
    }
    writes++
    res.writeHead(503).end('{"error":"Unavailable"}')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const run = async (...args) => {
    const proc = spawn(process.execPath, ['bin/relay.js', ...args], {
      env: {
        ...process.env,
        RELAY_TOKEN: 'fixture',
        RELAY_URL: 'http://127.0.0.1:' + server.address().port,
      },
    })
    return (await once(proc, 'close'))[0]
  }
  assert.equal(await run('status'), 0)
  assert.equal(reads, 2)
  assert.equal(await run('reserve', '42', 'cart.js'), 1)
  assert.equal(writes, 1)
})
test('MCP client reserves once, checks status and receives an actionable conflict', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const server = application(db, true).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const { key, id: owner } = await addAgent(db, 'demo', { name: 'Tool runner' })
  const { lease } = await db.tx((tx) => reserve(tx, 'demo', { issue: 700, paths: ['docs/'] }, owner))
  const proc = spawn(process.execPath, ['bin/relay.js', 'mcp'], {
    env: {
      ...process.env,
      RELAY_REQUIRE_CLEAR_PLAN: undefined,
      RELAY_TOKEN: key,
      RELAY_URL: 'http://127.0.0.1:' + server.address().port,
    },
  })
  const end = once(proc, 'exit')
  let output = ''
  proc.stdout.on('data', (x) => (output += x))
  const request = (id, method, params) =>
    proc.stdin.write(JSON.stringify({ id, jsonrpc: '2.0', method, params }) + '\n')
  request(1, 'initialize', {})
  request(2, 'tools/list')
  request(3, 'tools/call', { name: 'relay_reserve', arguments: { issue: 1234, paths: ['unit/'] } })
  request(4, 'tools/call', { name: 'relay_status', arguments: {} })
  request(5, 'tools/call', { name: 'relay_reserve', arguments: { issue: 1235, paths: ['unit/file'] } })
  const check = (paths) => ({
    name: 'relay_check',
    arguments: { id: lease.id, branch: lease.branch, paths },
  })
  request(6, 'tools/call', check(['docs/example.md']))
  request(7, 'tools/call', check(['docs/example.md', 'extra.md']))
  request(8, 'tools/call', {
    name: 'relay_request_run',
    arguments: {
      issue: 888,
      paths: ['cart.js'],
      goal: 'Fix totals',
      plan: 'Correct discount',
      outcome: 'One discount only',
    },
  })
  request(9, 'tools/call', {
    name: 'relay_intent',
    arguments: { id: lease.id, claims: [{ kind: 'table', op: 'change', key: 'cart' }] },
  })
  request(10, 'tools/call', check(['docs/example.md']))
  request(11, 'tools/call', {
    name: 'relay_intent',
    arguments: { id: lease.id, claims: [], intentVersion: 1 },
  })
  request(12, 'tools/call', {
    name: 'relay_intent',
    arguments: {
      id: lease.id,
      claims: [{ kind: 'table', op: 'change', key: 'cart' }],
      intentVersion: 0,
    },
  })
  request(13, 'tools/call', { name: 'relay_status', arguments: {} })
  proc.stdin.end()
  const [exit] = await end
  assert.equal(exit, 0)
  const rows = output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  assert.equal(rows[1].tools.length, 11)
  assert.equal(JSON.parse(rows[10].content[0].text).intentVersion, 2)
  assert.equal(rows[11].isError, true)
  assert.equal(JSON.parse(rows[12].content[0].text).find((l) => l.id === lease.id).intentVersion, 2)
  assert.equal(JSON.parse(rows[8].content[0].text).intent[0].key, 'cart')
  assert.deepEqual(JSON.parse(rows[9].content[0].text).alerts, [])
  assert.equal(JSON.parse(rows[7].content[0].text).state, 'requested')
  assert.ok(rows[1].tools.some((t) => t.name === 'relay_check'))
  assert.ok(rows[1].tools.some((t) => t.name === 'relay_ack'))
  assert.ok(rows[1].tools.some((t) => t.name === 'relay_cancel'))
  assert.match(rows[2].content[0].text, /Fixes #1234/)
  assert.match(rows[3].content[0].text, /WORK/)
  assert.equal(rows[4].isError, true)
  assert.equal(JSON.parse(rows[5].content[0].text).allowed, true)
  assert.equal(rows[6].isError, true)
  assert.equal(output.includes(key), false)
})

test('a runner checks the exact files and branch, acknowledges once and cannot replay a prior pause', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const server = application(db, true).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const blue = await addAgent(db, 'demo', { name: 'Blue' })
  const gold = await addAgent(db, 'demo', { name: 'Gold' })
  const create = (agent) =>
    db.tx((tx) => reserve(tx, 'demo', { issue: 472, paths: ['lib/', 'a.md'] }, agent.id))
  const { lease } = await create(blue)
  const { id, branch } = lease
  const cli = async (agent, args, expected, strict = false) => {
    const proc = spawn(process.execPath, ['bin/relay.js', ...args], {
      env: {
        ...process.env,
        RELAY_REQUIRE_CLEAR_PLAN: strict ? '1' : undefined,
        RELAY_TOKEN: agent.key,
        RELAY_URL: origin,
        RELAY_REVIEWED: undefined,
      },
    })
    let output = ''
    for (const stream of [proc.stdout, proc.stderr]) stream.on('data', (chunk) => (output += chunk))
    const [code] = await once(proc, 'close')
    assert.ok(!output.includes(agent.key))
    assert.equal(code, expected, output)
    return JSON.parse(output)
  }
  const check = ['check', id, branch, 'lib/file.js', 'a.md']
  assert.equal((await cli(blue, check, 3, true)).allowed, false)
  const peer = (await db.tx((tx) => reserve(tx, 'demo', { issue: 474, paths: ['auth.js'] }, gold.id)))
    .lease
  const plan = (owner, lease, op, key) =>
    db.tx((tx) => publish(tx, 'demo', owner.id, lease.id, { claims: [{ kind: 'api', key, op }] }))
  await plan(blue, lease, 'use', 'auth/login')
  assert.equal((await cli(blue, check, 0, true)).allowed, true)
  await plan(gold, peer, 'remove', '/auth')
  const blocked = await cli(blue, check, 3, true)
  assert.equal(blocked.action, 'COORDINATE')
  assert.equal(blocked.alerts[0].issue, 474)
  assert.deepEqual(await cli(blue, check, 3), blocked)
  await db.tx((tx) => release(tx, 'demo', peer.id, gold.id))
  assert.equal((await cli(blue, check, 0, true)).allowed, true)
  assert.equal((await cli(blue, check, 0)).allowed, true)
  await cli(gold, check, 1)
  await cli(blue, ['check', id, 'main', 'a.md'], 3)
  await cli(blue, [...check, 'lib/../extra'], 1)
  await cli(blue, [...check, 'lib/'], 3)
  await cli(blue, [...check, 'Lib/other'], 3)
  const pause = async () => {
    for (const sha of ['one', 'two', 'three'])
      await db.tx((tx) =>
        recordReview(tx, 'demo', { head: { ref: branch, sha }, number: 472 }, lease, 'Blocked'),
      )
    return (await instructions(db, blue.id))[0].pauseId
  }
  const first = await pause()
  const stopped = await cli(blue, check, 1)
  assert.equal(stopped.action, 'STOP')
  assert.equal(stopped.pauseId, first)
  const ack = ['ack', id, first]
  await cli(gold, ack, 3)
  const receipt = await cli(blue, ack, 0)
  assert.equal(receipt.action, 'STOP')
  assert.ok(receipt.acknowledgedAt)
  assert.deepEqual(await cli(blue, ack, 0), receipt)
  assert.deepEqual(await cli(blue, ['ack', id.toUpperCase(), first], 0), receipt)
  assert.equal((await instructions(db, blue.id))[0].acknowledgedAt, receipt.acknowledgedAt)
  assert.equal(
    (await db.all("select id from events where message like '%acknowledged the pause%'")).length,
    1,
  )
  await cli(blue, check, 1)
  const clear = async (pauseId, code) => {
    const res = await fetch(origin + '/api/repos/demo/resume/472', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ pauseId }),
    })
    assert.equal(res.status, code)
  }
  await clear(first, 200)
  await cli(blue, check, 0)
  await db.tx((tx) => release(tx, 'demo', id, blue.id))
  const secondLease = (await create(gold)).lease
  const next = await pause()
  assert.notEqual(first, next)
  await cli(blue, ack, 3)
  await clear(first, 409)
  const [task] = await instructions(db, gold.id)
  assert.equal(task.action, 'STOP')
  assert.equal(task.acknowledgedAt, null)
  assert.equal(task.pauseId, next)
  await cli(gold, ['ack', secondLease.id, next], 0)
  await db.tx((tx) => resume(tx, 'demo', 472, 'owner', next))
  assert.equal((await instructions(db, gold.id))[0].action, 'WORK')
})
