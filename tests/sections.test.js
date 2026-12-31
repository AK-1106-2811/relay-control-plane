import test from 'node:test'
import assert from 'node:assert/strict'
import { runOne } from '../server/worker.js'
import { connect, enqueue } from './database.js'
import { reserve, release, addAgent, handoff } from '../server/leases.js'
import { localReview } from '../server/core.js'
import { instructions } from '../server/conflicts.js'

test('mutual single-file sharing preserves issue, exclusive, retry, renewal and waitlist rules', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await db.all("insert into repos(id,name) values('9','shop')")
  const ids = []
  for (const name of ['One', 'Two', 'Three', 'Four']) ids.push((await addAgent(db, '9', { name })).id)
  const claim = (i, section, extra = {}, renew) =>
    db.tx((tx) => reserve(tx, '9', { issue: i + 1, paths: ['ui.js'], section, ...extra }, ids[i], renew))
  const a = (await claim(0, 'label', { requestKey: 'foo' })).lease
  await assert.rejects(claim(0, 'other', { requestKey: 'foo' }), { status: 409 })
  await assert.rejects(claim(1, 'zone', { paths: ['ui/'] }), { status: 400 })
  assert.equal((await claim(1, 'zone', { issue: 1 })).reason, 'issue_in_progress')
  assert.equal((await claim(1)).reason, 'scope_in_use')
  assert.equal((await claim(1, 'LABEL')).reason, 'scope_in_use')
  const b = (await claim(1, 'zone')).lease
  assert.equal(b.section, 'zone')
  assert.equal((await claim(0, undefined, {}, a.id)).lease.section, 'label')
  const c = await claim(2, 'label', { wait: true })
  assert.equal(c.action, 'WAIT')
  await db.tx((tx) => release(tx, '9', a.id))
  assert.equal((await instructions(db, ids[2]))[0].section, 'label')
  assert.equal((await claim(3, 'label')).reason, 'scope_in_use')
  assert.equal((await claim(3, undefined, { paths: ['ui.js/'] })).reason, 'scope_in_use')
})
test('racing claims have one owner per section, and pause stops handoff until resumed', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await db.all("insert into repos(id,name) values('9','shop')")
  const ids = []
  for (let i = 0; i < 5; i++) ids.push((await addAgent(db, '9', { name: 'Agent ' + i })).id)
  const claim = (i, section, wait = false) =>
    db.tx((tx) => reserve(tx, '9', { issue: i + 1, paths: ['ui.js'], section, wait }, ids[i]))
  const attempts = await Promise.all(['badge', 'Badge', 'zone', 'Zone'].map((s, i) => claim(i, s)))
  assert.equal(attempts.filter((a) => a.lease).length, 2)
  const badge = attempts.find((a) => a.lease?.section.toLowerCase() === 'badge').lease
  assert.equal((await claim(4, 'badge', true)).action, 'WAIT')
  assert.equal((await instructions(db, ids[4]))[0].section, 'badge')
  await db.all("update repos set paused=true where id='9'")
  await db.tx((tx) => release(tx, '9', badge.id))
  assert.equal((await instructions(db, ids[4]))[0].action, 'WAIT')
  await assert.rejects(claim(4, 'badge'), { status: 423 })
  await db.all("update repos set paused=false where id='9'")
  await db.tx((tx) => handoff(tx, '9'))
  const current = (await instructions(db, ids[4]))[0]
  assert.equal(current.action, 'WORK')
  assert.equal(current.section, 'badge')
})
function change(n, section, line, body, path = 'ui.js') {
  return {
    mergeBase: 'ancestor',
    lease: { section, issue: n, paths: [path] },
    pr: { number: n, base: { ref: 'main', sha: 'test' } },
    files: [
      {
        filename: path,
        status: 'modified',
        additions: 1,
        deletions: 1,
        patch: '@@ -' + line + ' +' + line + ' @@\n-old\n+' + body,
      },
    ],
  }
}
test('separate names cannot hide overlapping, incomplete, identical or differently based edits', () => {
  const a = change(1, 'badge', 2, 'return title')
  const status = (b) => localReview(a, [b]).status
  assert.equal(status(change(2, 'zone', 12, 'return code')), 'Needs review')
  for (const b of [
    change(2, 'zone', 2, 'return code'),
    change(2, 'zone', 12, 'return title'),
    change(2, undefined, 12, 'return code'),
  ])
    assert.equal(status(b), 'Overlap')
  const b = change(2, 'zone', 12, 'return code')
  b.files[0].deletions = 0
  assert.equal(status(b), 'Overlap')
  const c = change(2, 'zone', 12, 'return code')
  c.pr.base.sha = 'other'
  assert.equal(status(c), 'Overlap')
  for (const mergeBase of [undefined, 'older']) {
    assert.equal(status({ ...change(2, 'zone', 12, 'return code'), mergeBase }), 'Overlap')
  }
})
test('calculation warnings survive renamed identifiers but distinguish rates and calls', () => {
  const a = change(1, null, 1, 'return enabled ? Math.round(price * 0.9) : price', 'quote.ts')
  const outcome = (formula) => localReview(a, [change(2, null, 1, formula, 'pay.js')])
  const result = outcome('return user ? Math.round(total*0.9) : total;')
  assert.match(result.warnings[0], /quote.ts and pay.js/)
  assert.equal(result.signable, true)
  for (const formula of [
    'return user ? Math.floor(total*0.9) : total',
    'return user ? Math.round(total*0.8) : total',
    'return plain',
  ])
    assert.equal(outcome(formula).warnings.length, 0)
})

test('worker keeps the overlap gate until both section diffs have the same verified ancestor', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await db.all(
    "insert into repos(id,name,installation,branch,verifier) values('9','lab/shop','77','main','core')",
  )
  const prs = [],
    checks = [],
    base = 'a'.repeat(40)
  for (const n of [1, 2]) {
    const agent = await addAgent(db, '9', { name: 'Agent ' + n })
    const { lease } = await db.tx((tx) =>
      reserve(tx, '9', { issue: n, paths: ['ui.js'], section: 'part' + n }, agent.id),
    )
    prs.push({
      number: n,
      title: 'Task ' + n,
      user: { id: n },
      state: 'open',
      changed_files: 1,
      draft: false,
      mergeable: true,
      body: 'Fixes #' + n,
      head: { repo: { id: 9 }, sha: String(n).repeat(40), ref: lease.branch },
      base: { repo: { id: 9 }, sha: base, ref: 'main' },
    })
  }
  let ancestor
  const client = async () => async (path, method, body) => {
    if (path.startsWith('/pulls?')) return prs
    const n = Number(path.split('/')[2])
    if (path.startsWith('/issues/'))
      return { number: n, state: 'open', title: 'Task ' + n, body: 'Implement part' + n }
    if (path.startsWith('/pulls/'))
      return path.includes('/files?')
        ? change(n, 'part' + n, n * 10, 'return value' + n).files
        : prs[n - 1]
    if (path.startsWith('/compare/')) {
      const sha = path.includes('...' + prs[0].head.sha) ? base : ancestor
      if (!sha) throw Object.assign(Error('missing'), { http: 404 })
      return { merge_base_commit: { sha } }
    }
    if (path === '/check-runs') return { id: checks.push(body) }
    if (method === 'PATCH') return Object.assign(checks[n - 1], body)
    throw Error(path)
  }
  for (const [revision, expected] of [
    [undefined, 'Overlap'],
    [base, 'Needs review'],
    ['b'.repeat(40), 'Overlap'],
  ]) {
    ancestor = revision
    await enqueue(db, '9')
    await db.all('update jobs set due=now()')
    await runOne(db, client)
    assert.equal(await db.one('select error from jobs'), undefined)
    assert.deepEqual(
      (await db.all('select status from pulls')).map((x) => x.status),
      [expected, expected],
    )
  }
})
