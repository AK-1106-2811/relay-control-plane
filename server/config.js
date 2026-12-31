import { createPrivateKey } from 'node:crypto'
import { validateProvider } from './core.js'

function integer(env, key, min, max) {
  if (!env[key]) return
  const n = Number(env[key])
  if (!/^\d+$/.test(env[key]) || !Number.isSafeInteger(n) || n < min || n > max)
    throw Error('Invalid ' + key)
}

export function validateDatabase(value) {
  const url = URL.parse(value)
  if (
    !url ||
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    !url.hostname ||
    !url.pathname.slice(1) ||
    url.searchParams.has('host') ||
    url.searchParams.has('ssl') ||
    url.searchParams.has('connectionString')
  )
    throw Error('Invalid DATABASE_URL. Include a hostname and database name.')
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    const modes = url.searchParams.getAll('sslmode')
    if (modes.length !== 1 || modes[0] !== 'verify-full')
      throw Error('Remote DATABASE_URL requires sslmode=verify-full')
  }
}

export function ownershipTag(env) {
  const value = env.RELAY_GOOGLE_SITE_VERIFICATION
  if (!value || env.PRACTICE_BRANCH || !['staging', 'live'].includes(env.MODE)) return ''
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(value))
    throw Error('Invalid RELAY_GOOGLE_SITE_VERIFICATION. Use only the public content value.')
  return `<meta name="google-site-verification" content="${value}">`
}

export function validateRuntime(env) {
  ownershipTag(env)
  if (env.RELAY_PUBLIC_FREE !== undefined && !['true', 'false'].includes(env.RELAY_PUBLIC_FREE))
    throw Error('RELAY_PUBLIC_FREE must be true or false')
  if (env.RELAY_PUBLIC_FREE === 'true') {
    if (
      env.MODE !== 'live' ||
      env.PRACTICE_BRANCH ||
      env.RELAY_OWNER_ID ||
      env.RELAY_REPO_ID ||
      env.RELAY_STAGING_REVIEWER_ID ||
      env.RELAY_STAGING_HOLD ||
      env.RELAY_STAGING_GOOGLE_FILE
    )
      throw Error(
        'Public free access requires a separate live GitHub App and service without pilot settings',
      )
    if (
      env.MODEL_NAME ||
      env.MODEL_KEY ||
      env.MODEL_URL ||
      env.STRIPE_SECRET_KEY ||
      env.STRIPE_WEBHOOK_SECRET ||
      env.STRIPE_PRICE_ID ||
      env.STRIPE_LIVE === 'true' ||
      (env.BILLING_MODE && env.BILLING_MODE !== 'self-hosted')
    )
      throw Error('Public free access requires local checks with AI and payments disabled')
  }
  integer(env, 'WORKERS', 1, 10)
  integer(env, 'DB_POOL', 1, 1000)
  integer(env, 'MAX_CONTEXT_BYTES', 1, 2147483647)
  integer(env, 'DAILY_MODEL_CALLS', 1, 2147483647)
  if (env.METRICS_TOKEN && !/^[A-Za-z0-9_-]{32,256}$/.test(env.METRICS_TOKEN))
    throw Error('Use a 32–256 character base64url METRICS_TOKEN')
  integer(env, 'PORT', 1, 65535)
}

export function validateSettings(env) {
  validateRuntime(env)
  const demo = (env.MODE || 'demo') === 'demo'
  if (demo) {
    if (env.NODE_ENV === 'production') throw Error('Set MODE=live for production')
    return { demo }
  }
  if (env.MODE !== 'live') throw Error('Unknown MODE')
  if (env.RELAY_STAGING_REVIEWER_ID) throw Error('The staging reviewer is only supported in staging')
  for (const key of [
    'DATABASE_URL',
    'ORIGIN',
    'GH_APP_ID',
    'GH_APP_SLUG',
    'GH_PRIVATE_KEY',
    'GH_CLIENT_ID',
    'GH_CLIENT_SECRET',
    'GH_WEBHOOK_SECRET',
  ])
    if (!env[key]?.trim()) throw Error('Missing ' + key)
  integer(env, 'GH_APP_ID', 1, Number.MAX_SAFE_INTEGER)
  integer(env, 'PROXY_HOPS', 0, 32)
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw Error('TLS verification must be enabled')
  validateDatabase(env.DATABASE_URL)
  if (env.PRACTICE_BRANCH) throw Error('Use the separate pilot server for PRACTICE_BRANCH')
  if (
    !env.ORIGIN.startsWith('https://') ||
    URL.parse(env.ORIGIN)?.origin !== env.ORIGIN ||
    env.GH_WEBHOOK_SECRET.trim().length < 32
  )
    throw Error('Use HTTPS, canonical origin and strong webhook secret')
  if (!/^[a-zA-Z0-9-]+$/.test(env.GH_APP_SLUG)) throw Error('Invalid GH_APP_SLUG')
  try {
    const key = createPrivateKey(env.GH_PRIVATE_KEY.replace(/\\n/g, '\n'))
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) throw Error()
  } catch {
    throw Error('GH_PRIVATE_KEY must be a valid RSA private key of at least 2048 bits')
  }
  validateProvider(env)
  return { demo }
}
