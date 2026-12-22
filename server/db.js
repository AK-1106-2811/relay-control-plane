import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { randomBytes, createHash } from 'node:crypto'
export const hash = (s) => createHash('sha256').update(s).digest('hex')
export const token = () => randomBytes(32).toString('base64url')
export function fail(status, message, extra = {}) {
  throw Object.assign(new Error(message), { status, extra })
}
function wrap(client) {
  const all = async (sql, args = []) => (await client.query(sql, args)).rows
  return { all, one: async (...args) => (await all(...args))[0] }
}
export async function connect(url, dir) {
  const pool = url
    ? new pg.Pool({
        connectionString: url,
        max: Number(process.env.DB_POOL || 6),
        connectionTimeoutMillis: 6000,
        statement_timeout: 30000,
      })
    : null
  const client = pool || new (await import('@electric-sql/pglite')).PGlite(dir)
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  if (pool) {
    pool.on('error', (e) => console.error('Postgres connection error', e.code))
    // Concurrent cold starts must never interleave schema initialization.
    try {
      await pool.query('select pg_advisory_xact_lock(727650231);\n' + schema)
    } catch (error) {
      await pool.end()
      throw error
    }
  } else await client.exec(schema)
  return {
    ...wrap(client),
    close: () => (pool ? pool.end() : client.close()),
    tx: async (fn) => {
      if (!pool) return client.transaction((t) => fn(wrap(t)))
      const c = await pool.connect()
      try {
        await c.query('BEGIN')
        const result = await fn(wrap(c))
        await c.query('COMMIT')
        return result
      } catch (e) {
        await c.query('ROLLBACK')
        throw e
      } finally {
        c.release()
      }
    },
  }
}
export const log = (db, repo, kind, message) =>
  db.all('insert into events(repo,kind,message) values ($1,$2,$3)', [repo, kind, message])
export async function lock(db, id) {
  const repo = await db.one('select * from repos where id=$1 and not disabled for update', [id])
  if (!repo) fail(404, 'Repository is unavailable')
  return repo
}
export async function enqueue(db, id, target = 'sync', payload = {}) {
  await db.all(`update repos set version=version+1 where id=$1`, [id])
  await db.all(
    `insert into jobs(repo,target,payload,due) values($1,$2,$3,now()+interval '1 second')
 on conflict(repo,target) do update set payload=case
   when jobs.target='sync' and jobs.payload @> '{"force":true}' then excluded.payload || '{"force":true}'::jsonb
   else excluded.payload end,revision=jobs.revision+1,
 due=least(jobs.due,excluded.due),attempts=0,error=null`,
    [id, target, JSON.stringify(payload)],
  )
  const wake = setTimeout(() => process.emit('relay:queued'), 1250)
  wake.unref()
}
