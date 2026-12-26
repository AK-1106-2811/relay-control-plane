// RELAY adaptation of Foremerge's declared scope comparison. See THIRD-PARTY.md.
import { z } from 'zod'
import { fail } from './db.js'

export const claim = z
  .object({
    kind: z.enum(['api', 'symbol', 'table', 'rule', 'config', 'event']),
    key: z
      .string()
      .trim()
      .max(120)
      .regex(/^\/?[a-zA-Z0-9_$:{}-]+(?:[./][a-zA-Z0-9_$:{}-]+)*$/),
    op: z.enum(['use', 'change', 'remove', 'add']),
  })
  .strict()
const input = z
  .object({
    claims: z.array(claim).max(20),
    intentVersion: z.number().int().min(0).max(2147483647).optional(),
  })
  .strict()

// Match older declarations too, even if the agent omitted the initial slash.
function canonical(item) {
  return item.kind === 'api' && !item.key.startsWith('/') ? { ...item, key: '/' + item.key } : item
}

// A whole table includes its columns. Do not collapse equally named leaves.
function prefixes({ kind, key }) {
  const parts = key.split(kind === 'api' ? '/' : '.')
  return parts
    .map((_, i) => kind + ':' + parts.slice(0, i + 1).join(kind === 'api' ? '/' : '.'))
    .filter((k) => k !== kind + ':')
}

export function annotate(leases, tasks = leases) {
  const exact = new Map(),
    descendants = new Map()
  const add = (index, key, value) => {
    if (!index.has(key)) index.set(key, [])
    index.get(key).push(value)
  }
  const byId = new Map()
  for (const lease of leases) {
    if (!lease.intent?.length) continue
    const plan = lease.intent.map(canonical)
    byId.set(lease.id, plan)
    for (const item of plan) {
      const keys = prefixes(item)
      const entry = { id: lease.id, issue: lease.issue, item }
      add(exact, keys.pop(), entry)
      for (const key of keys) add(descendants, key, entry)
    }
  }
  for (const task of tasks) {
    const claims = byId.get(task.id)
    if (!claims) continue
    task.intent = claims
    task.alerts = []
    outer: for (const own of claims) {
      const keys = prefixes(own)
      const groups = [...keys.map((k) => exact.get(k)), descendants.get(keys.at(-1))]
      for (const group of groups)
        for (const peer of group || []) {
          if (peer.id === task.id || (own.op === 'use' && peer.item.op === 'use')) continue
          if (task.alerts.length === 20) {
            task.moreAlerts = true
            break outer
          }
          const ops = [own.op, peer.item.op]
          const advice = ops.includes('remove')
            ? 'Agree on a replacement before removal.'
            : ops.includes('use')
              ? 'Confirm the interface and test the consumer.'
              : 'Choose one owner or split the work.'
          task.alerts.push({ own, peer: peer.item, issue: peer.issue, advice })
        }
    }
  }
  return tasks
}

export async function withAlerts(db, agent, tasks) {
  if (!tasks.length) return tasks
  const active = await db.all(
    `select id,issue,intent from leases
    where repo=(select repo from agents where id=$1) and intent is not null
    and released is null and expires>clock_timestamp() and not controlled order by created,id`,
    [agent],
  )
  return annotate(active, tasks)
}

export function normalizeClaims(items) {
  const claims = items.map(canonical)
  if (claims.some((c) => c.key.length > 120))
    fail(400, 'API paths must fit in 120 characters including the leading slash.')
  if (new Set(claims.map((c) => c.kind + ':' + c.key)).size !== claims.length)
    fail(400, 'Declare one operation per resource.')
  return claims
}

export async function publish(db, repo, agent, id, body) {
  const data = input.parse(body)
  const claims = normalizeClaims(data.claims)
  const args = [claims.length ? JSON.stringify(claims) : null, repo, agent, z.uuid().parse(id)]
  const active = `repo=$2 and agent=$3 and id=$4 and not controlled
    and released is null and expires>clock_timestamp()`
  // Serialize competing writes. A retry of the current plan is a read, including after a clear.
  const current = await db.one(
    `select id,intent_version as "intentVersion",intent is null as empty,
    intent is not distinct from $1::jsonb as unchanged from leases where ${active} for update`,
    args,
  )
  if (!current) fail(404, 'Active ordinary reservation required.')
  const row = { id: current.id, intentVersion: current.intentVersion }
  if (!current.unchanged) {
    const first = data.intentVersion === undefined && current.empty && current.intentVersion === 0
    if (!first && data.intentVersion !== current.intentVersion)
      fail(409, 'Plan changed. Read status and review the latest plan before replacing it.', row)
    const saved = await db.one(
      `update leases set intent=$1::jsonb,intent_version=intent_version+1
      where ${active} and intent_version=$5 returning intent_version`,
      [...args, current.intentVersion],
    )
    if (!saved) fail(409, 'Reservation changed. Read status again.')
    row.intentVersion = saved.intent_version
  }
  return (await withAlerts(db, agent, [row]))[0]
}
