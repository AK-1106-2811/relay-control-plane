#!/usr/bin/env node
import { createInterface } from 'node:readline'
const { RELAY_TOKEN, RELAY_URL = 'http://127.0.0.1:4310' } = process.env
const [action, ...args] = process.argv.slice(2)
async function call(op, input = {}) {
  const url = new URL(RELAY_URL)
  if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(url.hostname))
    throw Error('Use an HTTPS Relay URL')
  if (!RELAY_TOKEN) throw Error('Set RELAY_TOKEN to the agent key')
  const { id, ...body } = input
  const list = op === 'list' || op === 'status',
    create = op === 'reserve'
  if (!create && !list && (!['renew', 'release', 'cancel'].includes(op) || !/^[0-9a-f-]{36}$/.test(id)))
    throw Error('Expected a lease UUID')
  const path = list || create ? '' : '/' + id + '/' + op
  const res = await fetch(url.origin + (op === 'status' ? '/v1/status' : '/v1/leases' + path), {
    method: list ? 'GET' : 'POST',
    redirect: 'error',
    headers: { authorization: 'Bearer ' + RELAY_TOKEN, 'content-type': 'application/json' },
    body: list ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  const result = await res.json()
  if (result.waiting)
    result.instructions =
      'Wait for relay_status to return WORK and a branch for this request ID. Do not edit while waiting.'
  if (!res.ok) throw Object.assign(Error(result.error), { result, code: res.status === 409 ? 3 : 1 })
  if (result.lease) {
    result.instructions =
      'Use branch ' +
      result.lease.branch +
      ' and include Fixes #' +
      result.lease.issue +
      ' in the PR. Stop work on expiration.'
  }
  return result
}
const id = { type: 'string', description: 'Lease UUID' }
const ttl = { type: 'integer', minimum: 5, maximum: 1440, description: 'Minutes from now' }
const tools = [
  [
    'status',
    'Read coordination decisions before every edit or retry. Obey STOP and WAIT actions.',
    {},
    [],
  ],
  [
    'reserve',
    'Reserve an issue and file paths before editing. On conflict, do not edit.',
    {
      issue: { type: 'integer', minimum: 1 },
      paths: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        description: 'Relative paths. End folders with /.',
      },
      ttl,
      requestKey: { type: 'string' },
      wait: {
        type: 'boolean',
        description:
          'If busy, join the waiting list for up to two hours. WAIT is never permission to edit.',
      },
    },
    ['issue', 'paths'],
  ],
  ['renew', 'Extend a lease before expiry or attempt to reclaim an expired lease.', { id, ttl }, ['id']],
  ['release', 'Release your lease when work finishes.', { id }, ['id']],
  ['list', 'List your active leases.', {}, []],
  ['cancel', 'Cancel a waiting request. Active leases require release.', { id }, ['id']],
].map(([name, description, properties, required]) => ({
  name: 'relay_' + name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
}))
async function mcp() {
  const write = (data) => console.log(JSON.stringify({ jsonrpc: '2.0', ...data }))
  for await (const line of createInterface({ input: process.stdin, terminal: false })) {
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      write({ id: null, error: { code: -32700, message: 'Parse error' } })
      continue
    }
    const { id, method, params } = msg || {}
    if (id === undefined) continue
    let result
    if (method === 'initialize')
      result = {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'relay', version: '1.0.0' },
      }
    else if (method === 'ping') result = {}
    else if (method === 'tools/list') result = { tools }
    else if (method === 'tools/call' && tools.some((t) => t.name === params?.name)) {
      try {
        const value = await call(params.name.slice(6), params.arguments)
        result = { content: [{ type: 'text', text: JSON.stringify(value) }] }
      } catch (e) {
        result = {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify(e.result || { error: e.message }) }],
        }
      }
    } else {
      write({ id, error: { code: -32601, message: 'Unknown method or tool' } })
      continue
    }
    write({ id, result })
  }
}
try {
  if (action === 'mcp') await mcp()
  else if (['reserve', 'list', 'status', 'renew', 'release', 'cancel'].includes(action)) {
    const input =
      action === 'reserve'
        ? {
            issue: Number(args[0]),
            paths: args.slice(1),
            requestKey: process.env.RELAY_REQUEST_KEY,
            wait: process.env.RELAY_WAIT === '1',
          }
        : action === 'list'
          ? {}
          : { id: args[0], ttl: args[1] ? Number(args[1]) : undefined }
    const result = await call(action, input)
    console.log(JSON.stringify(result, null, 2))
    if (result.waiting) process.exitCode = 4
  } else {
    console.error(
      'Usage: node bin/relay.js reserve ISSUE PATH... | list | status | cancel UUID | renew UUID [minutes] | release UUID | mcp',
    )
    process.exitCode = 2
  }
} catch (e) {
  console.error(JSON.stringify(e.result || { error: e.message }))
  process.exitCode = e.code === 3 ? 3 : 1
}
