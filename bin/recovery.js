#!/usr/bin/env node
import pg from 'pg'
import { readFile, writeFile } from 'node:fs/promises'
import { validateDatabase } from '../server/config.js'
import { recoveryManifest, recoveryDifferences } from '../server/recovery.js'

async function inspect(url) {
  validateDatabase(url)
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw Error()
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 10000,
    statement_timeout: 120000,
  })
  client.on('error', () => {
    process.exitCode = 1
  })
  try {
    await client.connect()
    await client.query('begin read only')
    const result = await recoveryManifest({
      all: async (sql, args) => (await client.query(sql, args)).rows,
    })
    await client.query('rollback')
    return result
  } finally {
    await client.end()
  }
}

const [operation, path, ...extra] = process.argv.slice(2)
if (
  !['record', 'verify'].includes(operation) ||
  !path ||
  extra.length ||
  !process.env.RELAY_RECOVERY_DB
) {
  console.error('Set RELAY_RECOVERY_DB and run node bin/recovery.js record FILE or verify FILE.')
  process.exitCode = 2
} else {
  try {
    const source = operation === 'verify' ? JSON.parse(await readFile(path, 'utf8')) : null
    const result = await inspect(process.env.RELAY_RECOVERY_DB)
    if (operation === 'record') {
      await writeFile(path, JSON.stringify(result) + '\n', { flag: 'wx', mode: 0o600 })
      console.log('Recorded the Relay database inventory. Keep it with the protected backup.')
    } else {
      const changed = recoveryDifferences(source, result)
      if (changed.length) {
        console.error('Restore mismatch in ' + changed.join(', ') + '. Keep the service offline.')
        process.exitCode = 3
      } else
        console.log('Inventory matches. Check access changes and missed deliveries before reopening.')
    }
  } catch (e) {
    // PostgreSQL errors and paths can contain credentials or private values.
    console.error(
      e.code === 'EEXIST'
        ? 'Manifest already exists. Choose a new file.'
        : 'Recovery check failed. Check the database, schema, permissions and manifest.',
    )
    process.exitCode = 1
  }
}
