import { application } from './app.js'
import { connect } from './db.js'
import { seed } from './demo.js'
import { workers } from './worker.js'
import { validateSettings } from './config.js'
import { drain } from './operations.js'
import { queueTimer } from './leases.js'
import { billingClient, billingTimer } from './billing.js'
const env = process.env
const { demo } = validateSettings(env)
const stripe = demo ? null : billingClient()
const db = await connect(demo ? null : env.DATABASE_URL, demo ? env.DEMO_DIR : undefined)
if (demo) await seed(db)
const stop = demo ? async () => {} : workers(db)
const stopQueue = queueTimer(db)
const stopBilling = billingTimer(db, stripe)
const app = application(db, demo, undefined, stripe)
const server = app.listen(Number(env.PORT || 4310), demo ? '127.0.0.1' : '0.0.0.0', () =>
  console.log('Relay ' + (demo ? 'demo' : 'live') + ' listening on ' + server.address().port),
)
const stopService = drain(server, [stop, stopQueue, stopBilling], db)
let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  app.locals.draining = true
  const deadline = setTimeout(() => {
    console.error('Shutdown timed out. Outstanding jobs will resume after their claims expire.')
    process.exit(1)
  }, 25000)
  deadline.unref()
  stopService()
    .catch(() => {
      console.error('Failed to drain service')
      process.exitCode = 1
    })
    .finally(() => clearTimeout(deadline))
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
