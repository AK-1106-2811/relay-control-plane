import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { connect, enqueue, hash } from './database.js'
import { checkLoginGrants, register, ingest } from '../server/github.js'
import { addAgent, reserve, snapshot } from '../server/leases.js'
import { runOne } from '../server/worker.js'

const repo = { id: '72', installation: '7', name: 'team/repo', branch: 'main' }
const remove = (db, delivery = 'removed') =>
  db.tx((t) =>
    ingest(t, 'installation_repositories', delivery, {
      action: 'removed',
      installation: { id: 7 },
      repositories_removed: [{ id: 72 }],
    }),
  )
async function setup(t) {
  const db = await connect()
  t.after(() => db.close())
  await register(db, repo)
  const blue = await addAgent(db, repo.id, { name: 'Blue' })
  const { lease } = await db.tx((tx) => reserve(tx, repo.id, { issue: 1, paths: ['cart.md'] }, blue.id))
  await enqueue(db, repo.id)
  return { db, blue, lease }
}

test('concurrent sign-ins cannot outlive a removal and unrelated grants remain usable', async (t) => {
  const { db } = await setup(t)
  const { started } = await db.one('select clock_timestamp()::text as started')
  const other = { ...repo, id: '73' }
  const another = { ...repo, installation: '8' }
  const issue = (id, repos) =>
    db.tx(async (tx) => {
      await checkLoginGrants(tx, repos, started)
      await tx.all("insert into sessions values($1,$2,now()+interval '15 minutes',$3)", [
        id,
        JSON.stringify({ repos }),
        started,
      ])
    })
  const results = await Promise.allSettled([
    issue('before', [repo, other]),
    issue('unrelated', [other, another]),
    remove(db),
    issue('after', [another, repo]),
  ])
  assert.equal(results[2].value, 'installation')
  assert.equal(results[1].status, 'fulfilled')
  for (const r of [results[0], results[3]])
    if (r.status === 'rejected') assert.equal(r.reason.status, 401)
  assert.deepEqual(await db.all('select id from sessions'), [{ id: 'unrelated' }])
  await assert.rejects(issue('late', [repo]), { status: 401 })
})

test('selected removal invalidates sessions, leases, waiters and reviews, then reconnects cleanly', async (t) => {
  const { db, blue } = await setup(t)
  const other = { ...repo, id: '73', name: 'team/other' }
  await register(db, other)
  const gold = await addAgent(db, repo.id, { name: 'Gold' })
  await db.tx((tx) => reserve(tx, repo.id, { issue: 2, paths: ['cart.md'], wait: true }, gold.id))
  for (const r of [repo, other])
    await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
      hash(r.id),
      JSON.stringify({ repos: [r] }),
    ])
  await db.all(
    "insert into subscriptions(id,repo,installation,live,payer,checkout_key) values($1,'72','7',false,'1',$2)",
    [randomUUID(), randomUUID()],
  )
  await db.all(
    "update repos set mixed=true,team_reviews=true,independent_review=true,ttl=900,paused=true,verifier='model',model_limit=5 where id='72'",
  )
  await db.all("insert into pulls(repo,num,title) values('72',1,'old private proposal')")
  await db.all(
    "insert into attestations(repo,num,digest,actor,note) values('72',1,'abc','reviewer','old note')",
  )
  await db.all("insert into reviews(repo,digest,result) values('72','abc','{}')")
  await db.all(
    "insert into change_requests(repo,num,sha,id,actor,actor_id,note) values('72',2,'abc',$1,'kim','77','old feedback')",
    [randomUUID()],
  )
  await db.all(
    "insert into rules(id,repo,first_path,second_path,origin) values($1,'72','a','b','old')",
    [randomUUID()],
  )
  assert.equal(await remove(db), 'installation')
  assert.equal(await remove(db), 'duplicate')
  await assert.rejects(snapshot(db, repo.id), { status: 404 })
  assert.deepEqual(await db.all('select id from sessions'), [{ id: hash('73') }])
  assert.equal((await snapshot(db, '73')).repo.disabled, false)
  await assert.rejects(register(db, repo, hash('72')), { status: 401 })
  for (const table of ['waitlist', 'jobs', 'reviews', 'attestations', 'change_requests'])
    assert.equal((await db.all(`select * from ${table} where repo='72'`)).length, 0)
  assert.equal(await db.one('select id from agents where id=$1', [blue.id]), undefined)
  assert.ok(
    (await db.one("select item from workspace_history where repo='72' and kind='leases'")).item.released,
  )
  assert.equal(
    (await db.one("select item from workspace_history where repo='72' and kind='attestations'")).item
      .note,
    'old note',
  )
  assert.equal(
    (await db.all("select distinct archive_id from workspace_history where repo='72'")).length,
    1,
  )
  const clean = await register(db, repo)
  assert.equal(clean.independent_review, false)
  assert.equal(
    (await db.one("select item from workspace_history where repo='72' and kind='change_requests'")).item
      .note,
    'old feedback',
  )
  assert.deepEqual(
    [clean.ttl, clean.paused, clean.verifier, clean.mixed, clean.team_reviews, clean.model_limit],
    [60, false, null, false, false, null],
  )
  const view = await snapshot(db, repo.id)
  for (const field of ['agents', 'leases', 'events', 'rules', 'holds', 'pulls', 'jobs', 'waiting'])
    assert.deepEqual(view[field], [])
  const history = await db.all("select item from workspace_history where repo='72'")
  assert.ok(history.length)
  assert.ok(!JSON.stringify(history).includes(hash(blue.key)))
  assert.equal((await db.all("select id from subscriptions where repo='72'")).length, 1)
  const replacement = await addAgent(db, repo.id, { name: 'Blue' })
  assert.notEqual(replacement.id, blue.id)
  await assert.rejects(
    db.tx((tx) => reserve(tx, repo.id, { issue: 1, paths: ['cart.md'] }, blue.id)),
    { status: 403 },
  )
})

test('a missing or late uninstall cannot carry the old workspace into a new installation', async (t) => {
  const { db } = await setup(t)
  const next = { ...repo, installation: '8' }
  await register(db, next)
  const agent = await addAgent(db, repo.id, { name: 'Blue' })
  await db.tx((tx) => ingest(tx, 'installation', 'late', { installation: { id: 7 }, action: 'deleted' }))
  const view = await snapshot(db, repo.id)
  assert.equal(view.repo.installation, '8')
  assert.deepEqual(
    view.agents.map((a) => a.id),
    [agent.id],
  )
  await db.tx((tx) =>
    ingest(tx, 'installation', 'pause', { installation: { id: 8 }, action: 'suspend' }),
  )
  await assert.rejects(snapshot(db, repo.id), { status: 404 })
})

for (const phase of ['start', 'model', 'publish'])
  test('reinstallation during ' + phase + ' discards late worker writes', async (t) => {
    const { db, lease } = await setup(t)
    await db.all("update jobs set due=now()-interval '1 second'")
    const pr = {
      number: 3,
      state: 'open',
      draft: false,
      body: 'Fixes #1',
      title: 'Total',
      changed_files: 1,
      head: { sha: 'a'.repeat(40), ref: lease.branch, repo: { id: 72 } },
      base: { sha: 'b'.repeat(40), repo: { id: 72 } },
    }
    let changed = false
    async function replace(at) {
      if (phase !== at) return
      await remove(db)
      await register(db, { ...repo, installation: '8' })
      changed = true
    }
    const client = async () => async (path, method) => {
      if (path.startsWith('/pulls?')) return [pr]
      if (path.startsWith('/pulls/3/files'))
        return [
          {
            filename: 'cart.md',
            status: 'added',
            patch: '@@ -0,0 +1 @@\n+Total',
            additions: 1,
            deletions: 0,
          },
        ]
      if (path === '/pulls/3') return pr
      if (path === '/issues/1') return { number: 1, state: 'open', title: 'Total' }
      if (path === '/check-runs') {
        await replace('start')
        return { id: 1 }
      }
      if (method === 'PATCH') {
        await replace('publish')
        return {}
      }
      throw Error('Unexpected call ' + path)
    }
    await runOne(db, client, async () => {
      await replace('model')
      return { spec: 'pass', reason: 'ok', peers: [] }
    })
    assert.ok(changed)
    const view = await snapshot(db, repo.id)
    assert.equal(view.repo.synced, null)
    for (const field of ['events', 'pulls', 'jobs']) assert.deepEqual(view[field], [])
    assert.deepEqual(await db.all('select * from reviews'), [])
  })
