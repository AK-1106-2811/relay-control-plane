import { once } from 'node:events'
import { z } from 'zod'
import { fail } from './db.js'

// A sequence number is lossless across the PostgreSQL and JSON boundary,
// even for events with identical timestamps or IDs above Number.MAX_SAFE_INTEGER.
const eventId = z
  .string()
  .refine((v) => /^(0|[1-9]\d{0,18})$/.test(v) && BigInt(v) <= 9223372036854775807n)
const filters = z
  .object({
    days: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(30),
    kind: z
      .string()
      .trim()
      .max(64)
      .regex(/^[^\x00]*$/)
      .default(''),
    query: z
      .string()
      .trim()
      .max(120)
      .regex(/^[^\x00]*$/)
      .default(''),
  })
  .strict()
const windowSpec = z
  .object({ through: eventId, since: z.iso.datetime(), count: z.number().int().nonnegative().safe() })
  .strict()
const page = filters.extend({ window: windowSpec.optional(), before: eventId.optional() })
const download = filters.extend({ window: windowSpec })

const match = `repo=$1 and id<=$2::bigint and at>=$3::timestamptz
  and at>=now()-interval '720 hours'
  and ($4='' or strpos(lower(message),lower($4))>0)`

async function start(db, repo, input) {
  const { since, through } = await db.one(
    `select now()-$2::integer*interval '24 hours' as since,
    coalesce(max(id),0)::text as through from events where repo=$1`,
    [repo, input.days],
  )
  const kinds = await db.all(
    `select kind,count(*)::int as count from events where ${match} group by kind order by kind`,
    [repo, through, since, input.query],
  )
  const count = kinds.reduce(
    (total, k) => total + (!input.kind || k.kind === input.kind ? k.count : 0),
    0,
  )
  return { window: { since, through, count }, kinds }
}

async function batch(db, repo, { window, kind, query }, before, limit) {
  const rows = await db.all(
    `select e.id::text as id,repo,kind,message,at from events e where ${match}
      and ($5='' or kind=$5) and ($6::bigint is null or e.id<$6)
      order by e.id desc limit $7`,
    [repo, window.through, window.since, query, kind, before ?? null, limit + 1],
  )
  const more = rows.length > limit
  if (more) rows.pop()
  return { items: rows, next: more ? rows.at(-1).id : null }
}

export async function activity(db, repo, body) {
  const input = page.parse(body)
  if (input.before && !input.window) fail(400, 'Open the first page before browsing older activity.')
  const view = input.window ? { window: input.window } : await start(db, repo, input)
  return { ...view, ...(await batch(db, repo, { ...input, ...view }, input.before, 50)) }
}

// Never hold a workspace lock or a database connection while the client
// downloads. Check membership and installation again before every batch.
export async function exportActivity(req, res) {
  const input = download.parse(req.body)
  const controller = new AbortController()
  const close = () => controller.abort()
  res.once('close', close)
  try {
    let before = null,
      count = 0
    do {
      const { items, next } = await req.workspace(
        (db) => batch(db, req.repo.id, input, before, 500),
        true,
      )
      if (res.destroyed) return
      if (!before) res.attachment('relay-events.json').type('application/json')
      const chunk = (before ? ',' : '[') + items.map((row) => JSON.stringify(row)).join(',')
      count += items.length
      if (count > input.window.count || (!next && count !== input.window.count))
        fail(409, 'Activity changed. Refresh and export again.')
      if (!res.write(chunk)) await once(res, 'drain', { signal: controller.signal })
      before = next
    } while (before)
    res.end(']')
  } catch (err) {
    if (res.destroyed) return
    if (res.headersSent) return res.destroy()
    res.removeHeader('Content-Disposition')
    throw err
  } finally {
    res.off('close', close)
  }
}
