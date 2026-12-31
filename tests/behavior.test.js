import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connect, enqueue } from './database.js'
import { addAgent, reserve } from '../server/leases.js'
import { instructions, checkWork } from '../server/conflicts.js'
import { localReview } from '../server/core.js'
import { ingest } from '../server/github.js'
import { issuePlan } from '../server/intents.js'
import { runOne } from '../server/worker.js'

function file(filename, lines) {
  const additions = lines.filter((l) => l.startsWith('+')).length
  const deletions = lines.filter((l) => l.startsWith('-')).length
  return {
    filename,
    status: deletions ? 'modified' : 'added',
    additions,
    deletions,
    patch:
      '@@ -' + (deletions ? 1 : 0) + ',' + deletions + ' +1,' + additions + ' @@\n' + lines.join('\n'),
  }
}
const change = (name, ...lines) => ({ pr: { number: 1 }, files: [file(name, lines)] })
const discount = (name, factor) => change(name, '+def discount(price): return price * ' + factor)
test('infer candidate policy collisions without executing patches or assuming a shared rule', () => {
  const a = discount('a.py', 0.9),
    b = discount('b.py', 0.8)
  for (const [left, right] of [
    [a, b],
    [b, a],
  ]) {
    const result = localReview(left, [right])
    assert.equal(result.status, 'Overlap')
    assert.equal(result.conflicts[0].relation, 'contradiction')
    for (const term of ['100', '90', '80', 'a.py:1', 'b.py:1'])
      assert.ok(result.probes[0].summary.includes(term))
  }
  const payment = change('payment.ts', '+export const payment = amount => amount * .9')
  const checkout = change(
    'checkout.js',
    '+function checkout(price) {',
    '+return price - price * 0.1;',
    '+}',
  )
  assert.match(localReview(payment, [checkout]).probes[0].summary, /81 if both/)
  for (const line of [
    '+def tax(price): return price * 0.8',
    '+def discount(price): return price * rate',
    '+def discount(price): return total * .8',
    '+def discount(price): return price * 0.8 or risky()',
  ])
    assert.equal(localReview(a, [change('other.py', line)]).status, 'Needs review')
  const embedded = ['+def clamp(value):', '+    return max(0, value)']
  const result = localReview(change('a.py', '+VAT = 1', ...embedded), [
    change('b.py', '+VAT = 2', ...embedded),
  ])
  assert.equal(result.conflicts[0].relation, 'duplicate')
  assert.equal(result.annotations[0].start_line, 2)
  assert.ok(!JSON.stringify(result).includes('max('))
  const both = localReview(change('a.py', '+def discount(price): return price * 0.9', ...embedded), [
    change('b.py', '+def discount(price): return price * 0.8', ...embedded),
  ])
  assert.match(both.conflicts[0].evidence, /90.*80.*Matching helper clamp/)
})
test('join direct named imports to changed signatures and report weakened tests', () => {
  for (const [ext, before, after, imp] of [
    ['py', 'def cost(x):', 'def cost(x,rate):', 'from lib import cost as price'],
    [
      'js',
      'export function cost(x) {',
      'export function cost(x,rate) {',
      "import { cost as price } from './lib.js'",
    ],
  ]) {
    const provider = change('lib.' + ext, '-' + before, '+' + after)
    const caller = change('use.' + ext, '+' + imp, '+price(100)')
    for (const [a, b] of [
      [caller, provider],
      [provider, caller],
    ]) {
      const result = localReview(a, [b])
      assert.equal(result.status, 'Overlap')
      assert.match(result.conflicts[0].evidence, /declares 2 arguments.*calls it with 1/)
    }
    for (const [source, call] of [
      [imp, 'price(100,1)'],
      [imp.replace('lib', 'other'), 'price(100)'],
    ])
      assert.equal(
        localReview(provider, [change('use.' + ext, '+' + source, '+' + call)]).status,
        'Needs review',
      )
  }
  const subject = change('test_cart.py', '-assert total == 90', '+assert total > 0')
  assert.match(localReview(subject, []).warnings[0], /equality/)
  const skipped = change('shop.test.js', "+test.skip('price', fn)")
  assert.match(localReview(skipped, []).warnings[0], /skipped/)
})
async function setup(t) {
  const db = await connect()
  t.after(() => db.close())
  await db.all(
    "insert into repos(id,name,installation,branch,verifier) values('9','local/shop','7','main','core')",
  )
  const agents = []
  for (const name of ['Blue', 'Gold']) agents.push((await addAgent(db, '9', { name })).id)
  const take = (n) =>
    db.tx((tx) =>
      reserve(tx, '9', { issue: n, paths: [n + '.py'], requestKey: 'worker' + n }, agents[n - 1]),
    )
  return { db, agents, take }
}
test('GitHub issue titles protect independent paths even when clients send no declarations', async (t) => {
  const { db, take } = await setup(t)
  assert.deepEqual(issuePlan('Delete endpoint /cart'), [{ kind: 'api', key: '/cart', op: 'remove' }])
  assert.equal(issuePlan('Do not remove rule cart.tax'), undefined)
  const post = (n, title, when, action = 'opened') =>
    db.tx((tx) =>
      ingest(tx, 'issues', title + when, {
        action,
        installation: { id: 7 },
        repository: { id: 9, full_name: 'local/shop', default_branch: 'main' },
        issue: { number: n, state: 'open', title, updated_at: when },
      }),
    )
  await post(1, 'Remove rule shop.tax', '2026-12-30T00:00:00Z')
  await post(2, 'Use rule shop.tax in reports', '2026-12-30T00:00:00Z')
  await post(2, 'Use rule wrong.name', '2026-12-29T00:00:00Z', 'edited')
  const { lease: a } = await take(1)
  const result = await take(2)
  assert.equal(result.action, 'COORDINATE')
  assert.equal((await take(2)).lease.id, result.lease.id)
  assert.equal((await instructions(db, a.agent))[0].action, 'COORDINATE')
  assert.equal(result.alerts[0].own.key, 'shop.tax')
  assert.ok(!JSON.stringify(await db.all('select * from issue_plans')).includes('in reports'))
})
test('worker publishes numeric evidence to both checks and agents, then clears it on correction', async (t) => {
  const { db, take } = await setup(t)
  const prs = [],
    checks = []
  for (const n of [1, 2]) {
    const { lease } = await take(n)
    prs.push({
      number: n,
      title: 'Pricing',
      body: 'Fixes #' + n,
      state: 'open',
      changed_files: 1,
      user: { id: n },
      draft: false,
      mergeable: true,
      head: { repo: { id: 9 }, sha: String(n).repeat(40), ref: lease.branch },
      base: { repo: { id: 9 }, sha: 'a'.repeat(40), ref: 'main' },
    })
  }
  const client = async () => async (path, method, body) => {
    if (path.startsWith('/pulls?')) return prs
    const n = Number(path.split('/')[2])
    if (path.startsWith('/issues/'))
      return { number: n, state: 'open', title: 'Pricing', body: 'Calculate totals' }
    if (path.startsWith('/pulls/'))
      return path.includes('/files?')
        ? (n === 2 && prs[1].head.sha.startsWith('3')
            ? change('2.py', '+def tax(price): return price * 1.2')
            : discount(n + '.py', n === 1 ? 0.9 : 0.8)
          ).files
        : prs[n - 1]
    if (path === '/check-runs') return { id: checks.push(body) }
    if (method === 'PATCH') return Object.assign(checks[n - 1], body)
    throw Error(path)
  }
  const run = async () => {
    await enqueue(db, '9')
    await db.all('update jobs set due=now()')
    await runOne(db, client)
    assert.deepEqual(await db.all('select error from jobs'), [])
  }
  await run()
  assert.equal(checks.length, 2)
  for (const check of checks) {
    assert.equal(check.conclusion, 'failure')
    assert.match(check.output.summary, /Modeled input 100/)
  }
  for (const l of await db.all('select * from leases')) {
    const [task] = await instructions(db, l.agent)
    assert.equal(task.action, 'COORDINATE')
    assert.match(task.conflicts[0].evidence, /100/)
    await assert.rejects(checkWork(db, l.agent, l.id, { branch: l.branch, paths: l.paths }), {
      status: 409,
    })
  }
  prs[1].head.sha = '3'.repeat(40)
  await run()
  assert.deepEqual(
    (await db.all('select status from pulls')).map((p) => p.status),
    ['Needs review', 'Needs review'],
  )
  assert.equal((await db.all("select * from events where message like '%Modeled input%'")).length, 2)
})
