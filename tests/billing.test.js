import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { connect, hash } from './database.js'
import { application } from '../server/app.js'
import { billingClient, reconcileDue } from '../server/billing.js'
import { reserveCall, subscription } from '../server/meter.js'
import { audit } from '../server/verify.js'

test('paid AI is isolated per installation, metered atomically, verified against Stripe and reversible', async (t) => {
  const env = process.env
  Object.assign(env, {
    BILLING_MODE: 'stripe',
    STRIPE_LIVE: 'true',
    STRIPE_SECRET_KEY: 'sk_test_fixture',
    STRIPE_PRICE_ID: 'price_test',
    STRIPE_WEBHOOK_SECRET: 'whsec_test',
    MODEL_URL: 'https://ai.example.org/',
    MODEL_NAME: 'reviewer',
    MODEL_KEY: 'test-key',
    AI_CALLS_PER_PERIOD: '3',
    DAILY_MODEL_CALLS: '10',
    ORIGIN: 'https://relay.test',
  })
  assert.throws(() => billingClient(), /Configure/)
  env.STRIPE_LIVE = 'false'
  const { webhooks } = billingClient()
  let created = 0,
    started = 0,
    fetches = 0,
    current
  const session = { id: 'cs_test', url: 'https://checkout.stripe.com/c/pay/test', status: 'open' }
  const stripe = {
    webhooks,
    prices: {
      retrieve: async (id) => ({
        id,
        livemode: false,
        active: true,
        unit_amount: 1000,
        billing_scheme: 'per_unit',
        recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
      }),
    },
    customers: {
      create: async (data, options) => {
        assert.ok(options.idempotencyKey)
        created++
        return { id: 'cus_test' }
      },
    },
    checkout: {
      sessions: {
        create: async (data, options) => {
          assert.equal(data.customer, 'cus_test')
          assert.equal(data.mode, 'subscription')
          assert.equal(data.line_items[0].price, env.STRIPE_PRICE_ID)
          assert.equal(data.client_reference_id, data.subscription_data.metadata.relay_account)
          assert.equal(data.success_url, 'https://relay.test/?billing=42#Settings')
          assert.ok(options.idempotencyKey)
          started++
          return session
        },
        retrieve: async () => session,
      },
    },
    subscriptions: {
      list: async ({ customer }) => {
        assert.equal(customer, 'cus_test')
        fetches++
        return { data: current ? [current] : [] }
      },
    },
    billingPortal: {
      sessions: {
        create: async ({ customer }) => {
          assert.equal(customer, 'cus_test')
          return { url: 'https://billing.stripe.com/p/session/test' }
        },
      },
    },
  }
  const db = await connect()
  const server = application(db, false, undefined, stripe).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await db.close()
  })
  const repo = { id: '42', installation: '8', name: 'team/shop', branch: 'main' }
  const base = 'http://127.0.0.1:' + server.address().port
  for (const [name, userId, role] of [
    ['sam', '1', 'admin'],
    ['alex', '2', 'admin'],
    ['kim', '3', 'reviewer'],
  ]) {
    await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
      hash(name),
      JSON.stringify({ login: name, userId, repos: [{ ...repo, role }] }),
    ])
  }
  const api = async (path, body, status = 200, user = 'sam') => {
    const r = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin: env.ORIGIN, cookie: 'sid=' + user, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await r.json()
    assert.equal(r.status, status, JSON.stringify(data))
    return data
  }
  const postEvent = async (id, valid = true, live = false) => {
    const payload = JSON.stringify({
      id,
      type: 'customer.subscription.updated',
      livemode: live,
      data: { object: { customer: 'cus_test', status: 'active' } },
    })
    const sig = webhooks.generateTestHeaderString({
      payload,
      secret: valid ? env.STRIPE_WEBHOOK_SECRET : 'wrong',
    })
    const r = await fetch(base + '/webhooks/stripe', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'stripe-signature': sig },
      body: payload,
    })
    assert.equal(r.status, valid && !live ? 200 : 400)
  }
  const info = await api('me')
  assert.equal(info.billing.live, false)
  await api('repos/42/connect', { verifier: 'model', providerId: info.provider.id })
  const snapshot = () => api('repos/42')
  assert.equal((await snapshot()).plan.active, false)
  await assert.rejects(reserveCall(db, '42'), /subscription required/)
  await api('repos/42/checkout', {}, 403, 'kim')
  const checkout = await api('repos/42/checkout', { price: 'wrong', customer: 'untrusted' })
  assert.equal(checkout.url, session.url)
  await api('repos/42/checkout', {})
  assert.equal(created, 1)
  assert.equal(started, 1)
  session.status = 'expired'
  await db.all('update subscriptions set next_check=now()')
  assert.equal(await reconcileDue(db, stripe), 1)
  assert.equal((await snapshot()).plan.status, 'expired')
  await api('repos/42/checkout', {})
  assert.equal(started, 2)
  assert.equal(created, 1)
  session.status = 'complete'
  await api('repos/42/checkout', {}, 409)
  fetches = 0
  await api('repos/42/checkout', {}, 403, 'alex')
  const account = (await api('me')).billing.accounts[0]
  assert.equal(account.installation, repo.installation)
  const portal = 'billing/' + account.id + '/portal'
  await api(portal, {}, 403, 'alex')
  assert.match((await api(portal, {})).url, /billing.stripe.com/)
  assert.equal((await snapshot()).plan.active, false)
  const now = Math.floor(Date.now() / 1000)
  const item = {
    price: { id: 'price_test' },
    quantity: 1,
    current_period_start: now - 3600,
    current_period_end: now + 3600,
  }
  current = {
    id: 'sub_test',
    status: 'active',
    livemode: false,
    customer: 'cus_test',
    metadata: { relay_account: account.id },
    items: { data: [item] },
    latest_invoice: { status: 'paid' },
  }
  await postEvent('evt_fake', false)
  await postEvent('evt_live', true, true)
  assert.equal(fetches, 0)
  await postEvent('evt_paid')
  await postEvent('evt_paid')
  assert.equal(fetches, 1)
  assert.equal((await snapshot()).plan.active, true)
  assert.equal((await subscription(db, { ...repo, installation: '9' })).active, false)
  await api('repos/42/checkout', {}, 409)
  await api('repos/42/budget', { limit: 11 }, 400)
  await api('repos/42/budget', { limit: 1 })
  const result = await Promise.allSettled(Array.from({ length: 5 }, () => reserveCall(db, '42')))
  assert.equal(result.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal((await snapshot()).plan.calls, 1)
  assert.equal((await snapshot()).usage.calls, 1)
  await api('repos/42/budget', { limit: null })
  let count = 0
  const model = async () => {
    count++
    return { spec: 'pass', reason: 'Meets requirements', peers: [] }
  }
  await audit(db, '42', { peers: [] }, model)
  await audit(db, '42', { peers: [] }, model)
  assert.equal(count, 1)
  await assert.rejects(
    audit(db, '42', { peers: [], target: 'failed' }, async () => {
      throw Error('Timeout')
    }),
    /Timeout/,
  )
  await assert.rejects(reserveCall(db, '42'), /period limit/)
  assert.equal((await snapshot()).usage.calls, 3)
  await postEvent('evt_again')
  assert.equal((await snapshot()).plan.calls, 3)
  current.status = 'past_due'
  await postEvent('evt_past_due')
  assert.equal((await snapshot()).plan.active, false)
  await assert.rejects(reserveCall(db, '42'), /subscription required/)
  current.status = 'active'
  item.current_period_start = now - 5
  item.current_period_end = now + 86400
  item.price.id = 'price_other'
  await postEvent('evt_wrong')
  assert.equal((await snapshot()).plan.active, false)
  item.price.id = 'price_test'
  current.latest_invoice.status = 'open'
  await postEvent('evt_unpaid')
  assert.equal((await snapshot()).plan.active, false)
  current.latest_invoice.status = 'paid'
  await api('repos/42/billing/refresh', {}, 403, 'alex')
  await api('repos/42/billing/refresh', {})
  assert.equal((await snapshot()).plan.calls, 0)
  await reserveCall(db, '42')
  await db.all("update subscriptions set checked=now()-interval '3 hours',next_check=now()")
  assert.equal((await snapshot()).plan.active, false)
  await assert.rejects(reserveCall(db, '42'), /subscription required/)
  assert.equal(await reconcileDue(db, stripe), 1)
  assert.equal(await reconcileDue(db, stripe), 0)
  assert.equal((await snapshot()).plan.active, true)
  assert.equal((await snapshot()).plan.calls, 1)
  await assert.rejects(reserveCall(db, '42', 'stale'), /consent changed/)
  current.status = 'canceled'
  await postEvent('evt_canceled')
  await postEvent('evt_paid_old')
  assert.equal((await snapshot()).plan.active, false)
  await api('repos/42/verifier', { verifier: 'core' })
  assert.equal((await snapshot()).repo.verifier, 'core')
  await db.all("update repos set disabled=true where id='42'")
  assert.equal((await api('me')).billing.accounts[0].state, 'canceled')
  await api(portal, {})
})
