import Stripe from 'stripe'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { enqueue, fail, lock, log } from './db.js'
import { paidMode, liveMode, periodLimit } from './meter.js'

const env = process.env
export function billingClient() {
  if (!paidMode()) {
    if (
      (env.BILLING_MODE && env.BILLING_MODE !== 'self-hosted') ||
      env.STRIPE_SECRET_KEY ||
      env.STRIPE_PRICE_ID ||
      env.STRIPE_WEBHOOK_SECRET
    )
      throw Error('Set BILLING_MODE=stripe to configure payments or remove the Stripe settings')
    return
  }
  if (
    !['true', 'false'].includes(env.STRIPE_LIVE) ||
    !env.STRIPE_SECRET_KEY?.startsWith(liveMode() ? 'sk_live_' : 'sk_test_') ||
    !env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') ||
    !env.STRIPE_PRICE_ID?.startsWith('price_') ||
    !Number.isInteger(periodLimit()) ||
    periodLimit() < 1 ||
    periodLimit() > 2147483647 ||
    !env.MODEL_KEY
  )
    throw Error(
      'Configure the model, Stripe mode, matching keys, recurring price and AI_CALLS_PER_PERIOD',
    )
  return new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 1, timeout: 12000 })
}

function checkoutUrl(session) {
  if (!session.url || new URL(session.url).origin !== 'https://checkout.stripe.com')
    fail(502, 'Checkout unavailable')
  return { url: session.url }
}
function identity(user) {
  if (user.practice || !user.userId) fail(403, 'Sign in again with GitHub to manage billing.')
  return String(user.userId)
}
const unfinished = ['pending', 'canceled', 'incomplete_expired', 'expired']
export async function checkout(db, stripe, repo, user) {
  const payer = identity(user)
  let row = await db.tx(async (t) => {
    const r = await lock(t, repo.id)
    if (r.installation !== repo.installation) fail(403, 'Refresh your GitHub access.')
    await t.all(
      'insert into subscriptions(id,repo,installation,live,payer,checkout_key) values($1,$2,$3,$4,$5,$6) on conflict(repo,installation,live) do nothing',
      [randomUUID(), r.id, r.installation, liveMode(), payer, randomUUID()],
    )
    return t.one('select * from subscriptions where repo=$1 and installation=$2 and live=$3', [
      r.id,
      r.installation,
      liveMode(),
    ])
  })
  if (row.payer !== payer)
    fail(403, 'Only the original billing owner can open checkout for this repository.')
  if (!unfinished.includes(row.state))
    fail(409, 'Manage the existing subscription in the billing portal.')
  const price = await stripe.prices.retrieve(env.STRIPE_PRICE_ID)
  if (
    !price.active ||
    price.livemode !== row.live ||
    price.recurring?.interval !== 'month' ||
    price.recurring.interval_count !== 1 ||
    price.recurring.usage_type !== 'licensed' ||
    !(price.unit_amount > 0) ||
    price.billing_scheme !== 'per_unit'
  )
    fail(409, 'Configure a fixed monthly price in the correct Stripe environment.')
  const metadata = { relay_account: row.id }
  if (!row.customer) {
    const customer = await stripe.customers.create(
      { metadata },
      { idempotencyKey: 'customer-' + row.id },
    )
    row = await db.one(
      'update subscriptions set customer=coalesce(customer,$2) where id=$1 returning *',
      [row.id, customer.id],
    )
  }
  if (row.checkout_session) {
    const session = await stripe.checkout.sessions.retrieve(row.checkout_session)
    if (session.status === 'open') return checkoutUrl(session)
    if (session.status !== 'expired' && !['canceled', 'incomplete_expired'].includes(row.state))
      fail(409, 'Payment is processing. Refresh billing status before continuing.')
    row = await db.one(
      "update subscriptions set checkout_session=null,checkout_key=$2,state='pending' where id=$1 and checkout_key=$3 and state=$4 returning *",
      [row.id, randomUUID(), row.checkout_key, row.state],
    )
    if (!row) fail(409, 'Checkout changed. Refresh to continue.')
  }
  const back = env.ORIGIN + '/?billing=' + repo.id + '#Settings'
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'subscription',
      customer: row.customer,
      client_reference_id: row.id,
      line_items: [{ price: price.id, quantity: 1 }],
      subscription_data: { metadata },
      success_url: back,
      cancel_url: back,
    },
    { idempotencyKey: 'checkout-' + row.checkout_key },
  )
  await db.all(
    "update subscriptions set checkout_session=$2,next_check=now()+interval '5 minutes' where id=$1 and checkout_key=$3",
    [row.id, session.id, row.checkout_key],
  )
  return checkoutUrl(session)
}

export async function portal(db, stripe, id, user) {
  const row = await db.one('select customer from subscriptions where id=$1 and payer=$2 and live=$3', [
    z.uuid().parse(id),
    identity(user),
    liveMode(),
  ])
  if (!row?.customer) fail(403, 'Only the billing owner can access this portal.')
  const entry = await stripe.billingPortal.sessions.create({
    customer: row.customer,
    return_url: env.ORIGIN + '/#Settings',
  })
  if (new URL(entry.url).origin !== 'https://billing.stripe.com') fail(502, 'Billing portal unavailable')
  return { url: entry.url }
}

export async function accounts(db, user) {
  if (!paidMode() || !user.userId || user.practice) return []
  // A payer must still be able to cancel after losing repository access.
  return db.all(
    'select id,repo,installation,state from subscriptions where payer=$1 and live=$2 and customer is not null',
    [String(user.userId), liveMode()],
  )
}

// Fetch the current subscription from Stripe. An event is only a notification,
// never the authority on which repository, customer or period to activate.
export async function reconcile(db, stripe, customer, eventId) {
  const row = await db.one(
    'update subscriptions set revision=revision+1 where customer=$1 and live=$2 returning *',
    [customer, liveMode()],
  )
  if (!row) return
  const list = await stripe.subscriptions.list({
    customer,
    status: 'all',
    limit: 100,
    expand: ['data.latest_invoice'],
  })
  const matches = list.data.filter(
    (s) => s.customer === customer && s.livemode === row.live && s.metadata?.relay_account === row.id,
  )
  const current =
    matches.find((s) => !['canceled', 'incomplete_expired'].includes(s.status)) || matches[0]
  if (row.state === 'pending' && (!current || current.id === row.subscription)) {
    if (!row.checkout_session) return
    const pending = await stripe.checkout.sessions.retrieve(row.checkout_session)
    if (pending.status === 'expired') {
      await db.all(
        "update subscriptions set state='expired' where id=$1 and revision=$2 and checkout_session=$3",
        [row.id, row.revision, row.checkout_session],
      )
    }
    return
  }
  if (!current) {
    if (row.subscription) throw Error('Unable to reconcile subscription')
    return
  }
  const item = current.items.data[0]
  const expected =
    current.items.data.length === 1 &&
    !current.items.has_more &&
    item.price.id === env.STRIPE_PRICE_ID &&
    item.quantity === 1
  const start = Number(item?.current_period_start),
    end = Number(item?.current_period_end)
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start)
    throw Error('Invalid subscription period')
  const state =
    current.status !== 'active'
      ? current.status
      : !expected
        ? 'wrong_price'
        : current.pause_collection
          ? 'paused'
          : current.latest_invoice?.status === 'paid'
            ? 'active'
            : 'unpaid'
  await db.tx(async (t) => {
    const repo = await t.one('select * from repos where id=$1 for update', [row.repo])
    if (
      eventId &&
      !(await t.one('insert into billing_events(id) values($1) on conflict do nothing returning id', [
        eventId,
      ]))
    )
      return
    const updated = await t.one(
      `update subscriptions set subscription=$3,state=$4,price=$5,
        period_start=to_timestamp($6),period_end=to_timestamp($7),ending=$8,checked=now(),
        next_check=now()+interval '30 minutes',
        calls=case when subscription is distinct from $3 or period_start is distinct from to_timestamp($6) then 0 else calls end
        where id=$1 and revision=$2 returning id`,
      [
        row.id,
        row.revision,
        current.id,
        state,
        item.price.id,
        start,
        end,
        Boolean(current.cancel_at_period_end || current.cancel_at),
      ],
    )
    if (!updated) throw Error('Billing update in progress')
    if (repo.disabled || repo.installation !== row.installation) return
    if (
      row.state !== state ||
      (state === 'active' && Date.now() - Number(row.checked) >= 7200000) ||
      row.subscription !== current.id ||
      Number(row.period_end) !== end * 1000 ||
      row.ending !== Boolean(current.cancel_at_period_end || current.cancel_at)
    ) {
      await log(
        t,
        row.repo,
        'billing',
        'AI subscription ' + state + (current.cancel_at_period_end ? ' · ends after this period' : ''),
      )
      if (repo.verifier === 'model') await enqueue(t, row.repo, 'sync', { force: true })
    }
  })
}

export async function billingWebhook(db, stripe, raw, signature) {
  let event
  try {
    event = stripe.webhooks.constructEvent(raw, signature, env.STRIPE_WEBHOOK_SECRET)
  } catch {
    fail(400, 'Invalid payment event')
  }
  if (event.livemode !== liveMode()) fail(400, 'Payment environment mismatch')
  if (
    ![
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'customer.subscription.paused',
      'customer.subscription.resumed',
      'invoice.paid',
      'invoice.payment_failed',
      'checkout.session.completed',
    ].includes(event.type)
  )
    return
  if (await db.one('select id from billing_events where id=$1', [event.id])) return
  const customer = event.data.object.customer
  if (typeof customer === 'string') await reconcile(db, stripe, customer, event.id)
}

export async function refreshBilling(db, stripe, repo, user) {
  const owner = identity(user)
  const account = await db.one(
    'select customer from subscriptions where repo=$1 and installation=$2 and live=$3 and payer=$4',
    [repo.id, repo.installation, liveMode(), owner],
  )
  if (!account?.customer) fail(403, 'Only the billing owner can refresh this subscription.')
  await reconcile(db, stripe, account.customer)
}

// Claim a small batch across replicas. Network requests happen outside transactions.
export async function reconcileDue(db, stripe) {
  const rows = await db.all(
    `update subscriptions s set next_check=now()+interval '5 minutes'
    from (select id from subscriptions where live=$1 and customer is not null and next_check<=now()
       and state not in ('canceled','incomplete_expired','expired') and (state<>'pending' or checkout_session is not null) order by next_check
       for update skip locked limit 20) q where s.id=q.id returning s.customer`,
    [liveMode()],
  )
  for (let i = 0; i < rows.length; i += 4) {
    const results = await Promise.allSettled(
      rows.slice(i, i + 4).map((r) => reconcile(db, stripe, r.customer)),
    )
    if (results.some((r) => r.status === 'rejected'))
      console.error('Subscription refresh delayed. Will retry.')
  }
  return rows.length
}
export function billingTimer(db, stripe) {
  if (!stripe) return async () => {}
  let working
  const tick = () => {
    if (!working)
      working = reconcileDue(db, stripe)
        .catch(() => console.error('Billing reconciliation failed'))
        .finally(() => {
          working = null
        })
  }
  const timer = setInterval(tick, 60000)
  timer.unref()
  tick()
  return async () => {
    clearInterval(timer)
    await working
  }
}
