import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { application } from '../server/app.js'
import { seed } from '../server/demo.js'
import { connect } from '../server/db.js'
import { addAgent } from '../server/leases.js'
test('MCP client reserves once, checks status and receives an actionable conflict', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const server = application(db, true).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const { key } = await addAgent(db, 'demo', { name: 'Tool runner' })
  const proc = spawn(process.execPath, ['bin/relay.js', 'mcp'], {
    env: { ...process.env, RELAY_TOKEN: key, RELAY_URL: 'http://127.0.0.1:' + server.address().port },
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
  proc.stdin.end()
  const [exit] = await end
  assert.equal(exit, 0)
  const rows = output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  assert.equal(rows[1].tools.length, 6)
  assert.ok(rows[1].tools.some((t) => t.name === 'relay_cancel'))
  assert.match(rows[2].content[0].text, /Fixes #1234/)
  assert.match(rows[3].content[0].text, /WORK/)
  assert.equal(rows[4].isError, true)
  assert.equal(output.includes(key), false)
})
