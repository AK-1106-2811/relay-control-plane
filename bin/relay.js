#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
const { RELAY_TOKEN, RELAY_URL = 'http://127.0.0.1:4310' } = process.env
const [action, ...args] = process.argv.slice(2)
// Some hosts return a temporary loading page after an idle period. Only
// repeat safe reads. Replaying a mutation could start or renew work twice.
async function request(url, options) {
  const read = options.method === 'GET'
  for (const delay of read ? [1000, 2000, 4000, 8000, 16000, 0] : [0]) {
    let res
    try {
      res = await fetch(url, { ...options, signal: AbortSignal.timeout(read ? 10000 : 15000) })
      if (![502, 503, 504].includes(res.status) || !delay) {
        const data = await res.json()
        return [res, data]
      }
      await res.body?.cancel()
    } catch (e) {
      if (!read || !delay || (res && !res.ok)) throw e
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
}
async function call(op, input = {}) {
  const url = new URL(RELAY_URL)
  if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(url.hostname))
    throw Error('Use an HTTPS Relay URL')
  if (!RELAY_TOKEN) throw Error('Set RELAY_TOKEN to the agent key')
  const { id: requestedId, ...body } = input
  const id = typeof requestedId === 'string' ? requestedId.toLowerCase() : undefined
  const list = op === 'list' || op === 'status' || op === 'run_status',
    create = op === 'reserve' || op === 'request_run' || op === 'next'
  if (
    !create &&
    !list &&
    (!['renew', 'release', 'cancel', 'ack', 'check', 'intent'].includes(op) ||
      !/^[0-9a-f-]{36}$/.test(id))
  )
    throw Error('Expected a lease UUID')
  const path = list || create ? '' : '/' + id + '/' + op
  if (op === 'status' && requestedId !== undefined && !/^[0-9a-f-]{36}$/.test(id))
    throw Error('Expected a lease UUID')
  if (op === 'run_status' && !/^[0-9a-f-]{36}$/.test(id)) throw Error('Expected a run UUID')
  const route =
    op === 'next'
      ? '/v1/next'
      : op === 'run_status'
        ? '/v1/runs/' + id
        : op === 'request_run'
          ? '/v1/runs'
          : op === 'status'
            ? '/v1/status' + (id ? '/' + id : '')
            : '/v1/leases' + path
  const [res, result] = await request(url.origin + route, {
    method: list ? 'GET' : 'POST',
    redirect: 'error',
    headers: { authorization: 'Bearer ' + RELAY_TOKEN, 'content-type': 'application/json' },
    body: list ? undefined : JSON.stringify(body),
  })
  if (result.waiting)
    result.instructions =
      'Wait for relay_status to return WORK and a branch for this request ID. Do not edit while waiting.'
  if (!res.ok) throw Object.assign(Error(result.error), { result, code: res.status === 409 ? 3 : 1 })
  if (op === 'next' && (!result.lease?.id || !Array.isArray(result.alerts)))
    throw Error('No confirmed assignment. Check status before continuing.')
  if (
    op === 'check' &&
    (result.allowed !== true ||
      result.id !== id ||
      result.branch !== body.branch ||
      result.action !== (body.reviewed ? 'REVIEW_FEEDBACK' : 'WORK') ||
      !(Date.parse(result.expires) > Date.now()))
  )
    throw Error('Relay did not confirm a current reservation. Stop before editing.')
  // Opt in at the runner, outside model-provided tool arguments. Older hosts
  // omit alerts, so they cannot accidentally grant strict edit permission.
  if (
    op === 'check' &&
    process.env.RELAY_REQUIRE_CLEAR_PLAN === '1' &&
    (!Array.isArray(result.alerts) || result.alerts.length || result.moreAlerts !== false)
  ) {
    const error = Array.isArray(result.alerts)
      ? 'Resolve plan warnings and check again before editing.'
      : 'Declare your plan on a supported Relay host before editing.'
    throw Object.assign(Error(error), {
      code: 3,
      result: {
        allowed: false,
        action: 'WAIT',
        error,
        alerts: result.alerts,
        moreAlerts: result.moreAlerts,
      },
    })
  }
  if (result.lease && result.action === 'COORDINATE') {
    result.instructions = result.reason || 'Resolve the plan conflict and check again before editing.'
  } else if (result.lease) {
    result.instructions =
      'Use branch ' +
      result.lease.branch +
      ' and include Fixes #' +
      result.lease.issue +
      ' in the PR. Stop work on expiration.' +
      (result.lease.section
        ? ' Use a separate checkout. Edit only section ' +
          result.lease.section +
          '. Coordinate before widening scope.'
        : '')
  }
  return result
}
const id = { type: 'string', description: 'Lease UUID' }
const ttl = { type: 'integer', minimum: 5, maximum: 1440, description: 'Minutes from now' }
const claims = {
  type: 'array',
  maxItems: 20,
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['kind', 'key', 'op'],
    properties: {
      kind: { type: 'string', enum: ['api', 'symbol', 'table', 'rule', 'config', 'event'] },
      key: {
        type: 'string',
        description: 'Case-sensitive resource, e.g. accounts.email or /users/profile',
        maxLength: 120,
      },
      op: { type: 'string', enum: ['use', 'change', 'remove', 'add'] },
    },
  },
}
const tools = [
  ...(process.env.RELAY_TASKS_FILE
    ? [
        [
          'next',
          'Reserve one available issue and publish its plan from the configured task file. Read alerts and run relay_check before editing.',
          {},
          [],
        ],
      ]
    : []),
  [
    'intent',
    'Declare planned changes for an active lease. Conflicts block edits and pushes. Coordinate, update the plan using intentVersion from status, then check again.',
    {
      id,
      intentVersion: {
        type: 'integer',
        minimum: 0,
        description: 'Current plan version from relay_status',
      },
      claims,
    },
    ['id', 'claims'],
  ],
  [
    'request_run',
    'Request an isolated managed draft. Only Relay executes this assignment. Do not edit locally.',
    {
      issue: { type: 'integer', minimum: 1 },
      goal: { type: 'string' },
      plan: { type: 'string' },
      outcome: { type: 'string' },
      paths: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 6 },
    },
    ['issue', 'goal', 'plan', 'outcome', 'paths'],
  ],
  [
    'run_status',
    'Read a managed run decision. This never grants local edit permission.',
    { id: { type: 'string', description: 'Managed run UUID' } },
    ['id'],
  ],
  [
    'status',
    'Read coordination decisions before editing. Obey STOP, WAIT and COORDINATE. After stopping, acknowledge the pause with relay_ack.',
    { id },
    [],
  ],
  [
    'check',
    'Check the assigned branch and every intended file immediately before editing or pushing. Stop on any error. For retries read the review before providing its reviewId.',
    {
      id,
      branch: { type: 'string', minLength: 1 },
      paths: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        maxItems: 500,
        description: 'Repository-relative filenames, including both sides of any rename.',
      },
      reviewed: {
        type: 'string',
        description: 'Current reviewId from status, only after reading feedback for this revision.',
      },
    },
    ['id', 'branch', 'paths'],
  ],
  [
    'ack',
    'Acknowledge a STOP after pausing work. This records receipt only. Stay stopped until a maintainer resumes the task and a fresh check passes.',
    { id, pauseId: { type: 'string', description: 'The pauseId received with STOP.' } },
    ['id', 'pauseId'],
  ],
  [
    'reserve',
    'Reserve an issue and paths before editing. Derive claims for affected shared resources from the task and code. Include them with the reservation. Stop on COORDINATE or WAIT.',
    {
      issue: { type: 'integer', minimum: 1 },
      paths: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        description: 'Relative paths. End folders with /.',
      },
      ttl,
      claims: { ...claims, minItems: 1 },
      requestKey: { type: 'string' },
      section: {
        type: 'string',
        description:
          'Optional function or section name for a single file. Use only in independent checkouts. Both assignments must opt in.',
      },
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
        serverInfo: { name: 'relay', version: '1.1.0' },
      }
    else if (method === 'ping') result = {}
    else if (method === 'tools/list') result = { tools }
    else if (method === 'tools/call' && tools.some((t) => t.name === params?.name)) {
      try {
        const value =
          params.name === 'relay_next'
            ? await nextTask(process.env.RELAY_TASKS_FILE)
            : await call(params.name.slice(6), params.arguments)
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
async function nextTask(file) {
  if (!file) throw Error('Provide a tasks JSON file.')
  const text = await readFile(file, 'utf8')
  let plan
  try {
    plan = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw Error('Invalid task file. Expected JSON.')
  }
  return call('next', plan)
}
async function reservationClaims() {
  if (!process.env.RELAY_PLAN_FILE) return
  const plan = JSON.parse(await readFile(process.env.RELAY_PLAN_FILE, 'utf8'))
  if (!Array.isArray(plan?.claims) || !plan.claims.length)
    throw Error('RELAY_PLAN_FILE must declare at least one claim.')
  return plan.claims
}
try {
  if (action === 'mcp') await mcp()
  else if (action === 'next') {
    const result = await nextTask(args[0])
    console.log(JSON.stringify(result))
    if (result.action === 'COORDINATE') process.exitCode = 3
  } else if (action === 'intent') {
    const { claims, intentVersion } = JSON.parse(await readFile(args[1], 'utf8'))
    const result = await call('intent', { id: args[0], claims, intentVersion })
    console.log(JSON.stringify(result, null, 2))
    if (result.action === 'COORDINATE') process.exitCode = 3
  } else if (action === 'request-run' || action === 'run-status') {
    const result =
      action === 'request-run'
        ? await call('request_run', JSON.parse(await readFile(args[0], 'utf8')))
        : await call('run_status', { id: args[0] })
    console.log(JSON.stringify(result, null, 2))
  } else if (
    ['reserve', 'list', 'status', 'renew', 'release', 'cancel', 'ack', 'check'].includes(action)
  ) {
    const input =
      action === 'check'
        ? { id: args[0], branch: args[1], paths: args.slice(2), reviewed: process.env.RELAY_REVIEWED }
        : action === 'ack'
          ? { id: args[0], pauseId: args[1] }
          : action === 'reserve'
            ? {
                issue: Number(args[0]),
                paths: args.slice(1),
                claims: await reservationClaims(),
                requestKey: process.env.RELAY_REQUEST_KEY,
                section: process.env.RELAY_SECTION,
                wait: process.env.RELAY_WAIT === '1',
              }
            : action === 'list'
              ? {}
              : { id: args[0], ttl: args[1] ? Number(args[1]) : undefined }
    const result = await call(action, input)
    console.log(JSON.stringify(result, null, 2))
    if (result.waiting) process.exitCode = 4
    if (result.action === 'COORDINATE') process.exitCode = 3
  } else {
    console.error(
      'Usage: node bin/relay.js next TASKS.json | intent UUID PLAN.json | request-run INTENT.json | run-status UUID | reserve ISSUE PATH... | list | status [UUID] | check UUID BRANCH FILE... | ack UUID PAUSE_ID | cancel UUID | renew UUID [minutes] | release UUID | mcp',
    )
    process.exitCode = 2
  }
} catch (e) {
  console.error(JSON.stringify(e.result || { error: e.message }))
  process.exitCode = e.code === 3 ? 3 : 1
}
