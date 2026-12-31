import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { connect as open } from '../server/db.js'
export { hash, enqueue } from '../server/db.js'

// Keep each test independent even when the runner starts multiple files at once.
export async function connect() {
  const value = process.env.RELAY_TEST_DB
  if (!value) return open()
  if (!/^postgresql:\/\/[^/?#]+@(localhost|127\.0\.0\.1)(:\d+)?\/relay_ci$/.test(value))
    throw Error('Use a disposable local relay_ci database')
  const url = new URL(value)
  const schema = 'relay_test_' + randomUUID().replaceAll('-', '')
  const control = new pg.Client({ connectionString: value })
  await control.connect()
  let db
  try {
    await control.query('create schema ' + schema)
    url.searchParams.set('options', '-csearch_path=' + schema)
    db = await open(url.href)
    const meta = await db.one('select current_schema() as name')
    if (meta.name !== schema) throw Error('Test schema is not isolated')
    return {
      ...db,
      close: async () => {
        try {
          await db.close()
          await control.query('drop schema ' + schema + ' cascade')
        } finally {
          await control.end()
        }
      },
    }
  } catch (e) {
    await db?.close()
    await control.end()
    throw e
  }
}
