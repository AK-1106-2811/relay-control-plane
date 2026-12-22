import { application } from './app.js'
import { connect } from './db.js'
import { seed } from './demo.js'
import { workers } from './worker.js'
import { validateProvider } from './core.js'
import { queueTimer } from './leases.js'
import { billingClient, billingTimer } from './billing.js'
const env = process.env
const demo = (env.MODE || 'demo') === 'demo'
if (!demo) {
  if (env.MODE !== 'live') throw new Error('Unknown MODE')
  if (!/^\d+$/.test(env.GH_APP_ID)) throw new Error('Set GH_APP_ID to the numeric GitHub App ID')
  for (const key of ['WORKERS', 'DB_POOL', 'MAX_CONTEXT_BYTES', 'DAILY_MODEL_CALLS']) {
    if (env[key] && (!Number.isSafeInteger(Number(env[key])) || Number(env[key]) <= 0))
      throw new Error('Invalid ' + key)
  }
  for (const k of [
    'DATABASE_URL',
    'ORIGIN',
    'GH_APP_ID',
    'GH_APP_SLUG',
    'GH_PRIVATE_KEY',
    'GH_CLIENT_ID',
    'GH_CLIENT_SECRET',
    'GH_WEBHOOK_SECRET',
  ]) {
    if (!env[k]) throw new Error('Missing ' + k)
  }
  validateProvider(env)
  if (
    !env.ORIGIN.startsWith('https://') ||
    new URL(env.ORIGIN).origin !== env.ORIGIN ||
    env.GH_WEBHOOK_SECRET.length < 32
  )
    throw new Error('Use HTTPS, canonical origin and strong webhook secret')
} else if (env.NODE_ENV === 'production') throw new Error('Set MODE=live for production')
const stripe = demo ? null : billingClient()
const db = await connect(demo ? null : env.DATABASE_URL, demo ? env.DEMO_DIR : undefined)
if (demo) await seed(db)
const stop = demo ? async () => {} : workers(db)
const stopQueue = queueTimer(db)
const stopBilling = billingTimer(db, stripe)
const server = application(db, demo, undefined, stripe).listen(
  Number(env.PORT || 4310),
  demo ? '127.0.0.1' : '0.0.0.0',
  () => console.log('Relay ' + (demo ? 'demo' : 'live') + ' listening on ' + server.address().port),
)
async function shutdown() {
  server.close()
  await stop()
  await stopQueue()
  await stopBilling()
  await db.close()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
