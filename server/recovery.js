import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

// Fixed identifiers only. Never use the input manifest to construct SQL.
export const recoveryTables = [
  'repos',
  'agents',
  'leases',
  'controlled_runs',
  'waitlist',
  'issue_plans',
  'watch_reports',
  'pulls',
  'events',
  'deliveries',
  'jobs',
  'github_limits',
  'reviews',
  'usage_daily',
  'subscriptions',
  'billing_events',
  'request_windows',
  'sessions',
  'mcp_clients',
  'mcp_grants',
  'mcp_setups',
  'mcp_used_tokens',
  'free_service',
  'login_attempts',
  'session_revocations',
  'installation_revocations',
  'rules',
  'holds',
  'strikes',
  'workspace_history',
  'attestations',
  'change_requests',
]

// Sort compact row hashes on the server. Only counts and an aggregate digest
// leave this function. Cursor batches keep client memory bounded on large logs.
async function inventory(db, relation) {
  const hash = createHash('sha256')
  let count = 0
  await db.all(`declare relay_rows no scroll cursor for
    select sha256(convert_to(to_jsonb(item)::text,'UTF8')) as fingerprint
    from ${relation} item order by fingerprint`)
  for (;;) {
    const rows = await db.all('fetch forward 1000 from relay_rows')
    count += rows.length
    for (const row of rows) hash.update(row.fingerprint)
    if (rows.length < 1000) break
  }
  await db.all('close relay_rows')
  return { count, digest: hash.digest('hex') }
}

// Must be first in a dedicated transaction. No schema initialization, workers,
// API clients or writes are permitted when examining a backup or a restore.
export async function recoveryManifest(db) {
  await db.all('set transaction isolation level repeatable read, read only')
  await db.all("set local time zone 'UTC'")
  await db.all("set local datestyle='ISO, YMD'")
  await db.all("set local bytea_output='hex'")
  await db.all('set local row_security=off')
  await db.all("set local lock_timeout='5s'")
  const expected = [...recoveryTables]
  const available = await db.all(`select c.relname from pg_catalog.pg_class c
    where c.relnamespace=current_schema()::regnamespace and c.relkind='r'`)
  const names = new Set(available.map((r) => r.relname))
  if (names.has('relay_registration')) expected.push('relay_registration')
  if (!expected.every((name) => names.has(name))) throw Error('Incomplete Relay schema')
  const schema = await db.all(
    `select c.relname, a.attname, format_type(a.atttypid,a.atttypmod) as type,
      a.attnotnull,pg_get_expr(d.adbin,d.adrelid) as default_value
    from pg_catalog.pg_class c join pg_catalog.pg_attribute a on a.attrelid=c.oid
    left join pg_catalog.pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
    where c.relnamespace=current_schema()::regnamespace and c.relname=any($1::text[])
      and a.attnum>0 and not a.attisdropped order by c.relname collate "C",a.attnum`,
    [expected],
  )
  const indexes = await db.all(
    `select indexdef from pg_catalog.pg_indexes
    where schemaname=current_schema() and tablename=any($1::text[]) order by indexdef collate "C"`,
    [expected],
  )
  const constraints = await db.all(
    `select c.relname, k.conname, pg_get_constraintdef(k.oid) as definition
    from pg_catalog.pg_class c join pg_catalog.pg_constraint k on k.conrelid=c.oid
    where c.relnamespace=current_schema()::regnamespace and c.relname=any($1::text[])
    order by c.relname collate "C", k.conname collate "C"`,
    [expected],
  )
  const definitions = createHash('sha256')
    .update(JSON.stringify([schema, indexes, constraints]))
    .digest('hex')
  const tables = {}
  for (const name of expected) tables[name] = await inventory(db, name)
  // The internal WAL reservation counter changes on restore. Only the
  // position and whether the next call advances it affect new event IDs.
  tables.events_id_seq = await inventory(db, '(select last_value,is_called from events_id_seq)')
  return { format: 1, definitions, tables }
}

export function recoveryDifferences(source, restored) {
  if (!source || source.format !== 1 || !source.tables || typeof source.tables !== 'object')
    throw Error('Invalid recovery manifest')
  const differences = []
  if (source.definitions !== restored.definitions) differences.push('schema')
  if (!isDeepStrictEqual(Object.keys(source.tables).sort(), Object.keys(restored.tables).sort()))
    differences.push('table list')
  for (const [name, value] of Object.entries(restored.tables))
    if (!isDeepStrictEqual(source.tables[name], value)) differences.push(name)
  return differences
}
