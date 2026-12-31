import { z } from 'zod'
import { enqueue, fail, lock, log } from './db.js'

export const paidMode = () => process.env.BILLING_MODE === 'stripe'
export const liveMode = () => process.env.STRIPE_LIVE === 'true'
export const periodLimit = () => Number(process.env.AI_CALLS_PER_PERIOD)
const ceiling = () => Math.min(2147483647, Number(process.env.DAILY_MODEL_CALLS || 100))
const daily = (repo) => Math.min(repo.model_limit ?? ceiling(), ceiling())
const eligible =
  "state='active' and price=$4 and period_start<=now() and period_end>now() and checked>now()-interval '2 hours'"

export async function setBudget(db, id, input, actor) {
  const { limit } = z
    .object({ limit: z.number().int().min(0).max(ceiling()).nullable() })
    .strict()
    .parse(input)
  const repo = await lock(db, id)
  if (repo.model_limit === limit) return
  await db.all('update repos set model_limit=$2 where id=$1', [id, limit])
  await log(
    db,
    id,
    'budget',
    actor + ' set the daily AI request limit to ' + (limit ?? 'the host maximum') + '.',
  )
  if (repo.verifier === 'model') await enqueue(db, id)
}

export async function subscription(db, repo, userId) {
  if (!paidMode()) return null
  const row = await db.one(
    `select state,period_end,ending,calls,payer,subscription,
    (${eligible}) as valid
    from subscriptions where repo=$1 and installation=$2 and live=$3`,
    [repo.id, repo.installation, liveMode(), process.env.STRIPE_PRICE_ID],
  )
  return {
    active: Boolean(row?.valid),
    status: row?.state || 'free',
    until: row?.period_end,
    ending: row?.ending,
    payer: Boolean(userId && row?.payer === userId),
    claimed: Boolean(row),
    calls: row?.calls || 0,
    limit: periodLimit(),
    live: liveMode(),
  }
}
export async function usage(db, repo) {
  const days = await db.all(
    `select to_char(day,'YYYY-MM-DD') as day,calls,measured,input_tokens,output_tokens,day=(now() at time zone 'UTC')::date as today
    from usage_daily where repo=$1 and day>=(now() at time zone 'UTC')::date-6 order by day desc`,
    [repo.id],
  )
  return { calls: days.find((d) => d.today)?.calls || 0, limit: daily(repo), maximum: ceiling(), days }
}
function exhausted(message, reset) {
  throw Object.assign(new Error(message), {
    after: Math.max(1, Math.ceil((reset - Date.now()) / 1000)),
    budget: true,
  })
}
// Account for attempts before network I/O. A rejected reservation consumes neither
// quota, even with multiple workers. Cached reports never reach this function.
export async function reserveCall(db, id, providerId, write = db.tx) {
  return write(async (tx) => {
    const repo = await lock(tx, id)
    if (
      providerId !== undefined &&
      (!providerId || repo.verifier !== 'model' || repo.provider_id !== providerId)
    )
      throw Object.assign(Error('Provider consent changed'), { stale: true })
    if (paidMode()) {
      const row = await tx.one(
        `select id,calls,period_end from subscriptions where repo=$1 and installation=$2 and live=$3
        and ${eligible} for update`,
        [id, repo.installation, liveMode(), process.env.STRIPE_PRICE_ID],
      )
      if (!row || repo.verifier !== 'model')
        throw Object.assign(Error('AI subscription required'), { stale: true })
      if (row.calls >= periodLimit()) exhausted('AI period limit reached', new Date(row.period_end))
      await tx.all('update subscriptions set calls=calls+1 where id=$1', [row.id])
    }
    const max = daily(repo)
    const granted =
      max &&
      (await tx.one(
        `insert into usage_daily(repo,day,calls) values($1,(now() at time zone 'UTC')::date,1)
      on conflict(repo,day) do update set calls=usage_daily.calls+1 where usage_daily.calls<$2 returning to_char(day,'YYYY-MM-DD') as day`,
        [id, max],
      ))
    if (!granted) {
      const midnight = new Date()
      midnight.setUTCHours(24, 0, 0, 0)
      exhausted('Daily model limit reached', midnight)
    }
    return granted.day
  })
}

// Only the provider envelope can supply counts. Unknown usage is never
// extrapolated from payload bytes or estimated from the model's answer.
export async function recordTokens(tx, repo, day, usage) {
  const input = usage?.prompt_tokens,
    output = usage?.completion_tokens
  if (![input, output].every((n) => Number.isInteger(n) && n >= 0 && n <= 2147483647)) return
  await tx.all(
    `update usage_daily set measured=measured+1, input_tokens=input_tokens+$3,
 output_tokens=output_tokens+$4 where repo=$1 and day=$2 and measured<calls`,
    [repo, day, input, output],
  )
}
