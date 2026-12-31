import test from 'node:test'
import assert from 'node:assert/strict'
import { annotate, publish } from '../server/intents.js'
import { seed } from '../server/demo.js'
import { addAgent, reserve, release, snapshot } from '../server/leases.js'
import { instructions, checkWork } from '../server/conflicts.js'
import { connect } from './database.js'
import { changes, inspect } from '../bin/inspect.js'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const claim = (key, op = 'use', kind = 'table') => ({ key, op, kind })
test('segment boundaries, resource kinds, read pairs and output cap', () => {
  const items = [
    claim('/cart', 'remove', 'api'),
    claim('/cart/pay', 'use', 'api'),
    claim('/carton', 'use', 'api'),
    claim('/cart'),
    claim('users'),
    claim('users'),
  ]
  const rows = annotate(items.map((c, id) => ({ id, issue: id, intent: [c] })))
  assert.deepEqual(
    rows.map((r) => r.alerts.length),
    [1, 1, 0, 0, 0, 0],
  )
  const many = annotate(
    Array.from({ length: 25 }, (_, id) => ({ id, issue: id, intent: [claim('users', 'change')] })),
  )
  assert.equal(many[0].alerts.length, 20)
  assert.ok(many[0].moreAlerts)
})
test('only live owned plans block conflicting work', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const make = async (n) => {
    const agent = await addAgent(db, 'demo', { name: 'Worker ' + n })
    return (await db.tx((tx) => reserve(tx, 'demo', { issue: n, paths: [n + '.js'] }, agent.id))).lease
  }
  const a = await make(111),
    b = await make(112)
  const put = (l, claims, owner = l.agent, intentVersion) =>
    db.tx((tx) => publish(tx, 'demo', owner, l.id, { claims, intentVersion }))
  await assert.rejects(put(a, [], b.agent), { status: 404 })
  await assert.rejects(put(a, [claim('x'), claim('x', 'remove')]), { status: 400 })
  await assert.rejects(put(a, [claim('../bad')]))
  await put(a, [claim('users', 'remove')])
  assert.equal((await put(b, [claim('users.email')])).alerts[0].issue, 111)
  assert.equal((await instructions(db, a.agent))[0].alerts[0].issue, 112)
  assert.equal((await snapshot(db, 'demo')).leases.find((l) => l.id === a.id).alerts.length, 1)
  const check = () => checkWork(db, b.agent, b.id, { branch: b.branch, paths: b.paths })
  await assert.rejects(check(), { status: 409, message: /Plan conflict with #111/ })
  await put(a, [], a.agent, 1)
  assert.equal((await check()).alerts.length, 0)
  await put(a, [claim('users', 'change')], a.agent, 2)
  await db.tx((tx) => release(tx, 'demo', a.id, a.agent))
  assert.equal((await check()).alerts.length, 0)
  await assert.rejects(put(a, []), { status: 404 })
  await db.all("update leases set expires=now()-interval '1 minute' where id=$1", [b.id])
  await assert.rejects(put(b, []), { status: 404 })
})
test('normalizing paths and rejecting stale replacements, clears and concurrent edits', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const make = async (issue) => {
    const agent = await addAgent(db, 'demo', { name: 'Writer ' + issue })
    return (await db.tx((tx) => reserve(tx, 'demo', { issue, paths: [issue + '.ts'] }, agent.id))).lease
  }
  const a = await make(71),
    b = await make(72)
  const push = (lease, claims, intentVersion) =>
    db.tx((tx) => publish(tx, 'demo', lease.agent, lease.id, { claims, intentVersion }))
  const first = [claim('/auth', 'remove', 'api')]
  const second = [claim('pay', 'change', 'api')]
  await assert.rejects(push(a, [...first, claim('auth', 'change', 'api')]), { status: 400 })
  const initial = await push(a, first)
  assert.equal(initial.intentVersion, 1)
  const caller = await push(b, [claim('auth/login', 'use', 'api')])
  assert.equal(caller.intent[0].key, '/auth/login')
  assert.equal(caller.alerts.length, 1)
  assert.equal((await push(a, first)).intentVersion, 1)
  await assert.rejects(push(a, second), { status: 409 })
  assert.equal((await push(a, second, 1)).intentVersion, 2)
  await assert.rejects(push(a, first, 0), { status: 409 })
  await assert.rejects(push(a, [], 1), { status: 409 })
  assert.equal((await push(a, second, 1)).intentVersion, 2)
  const [status] = await instructions(db, a.agent)
  assert.equal(status.intentVersion, 2)
  assert.equal(status.intent[0].key, '/pay')
  assert.equal((await push(a, [], 2)).intentVersion, 3)
  assert.equal((await push(a, [], 2)).intentVersion, 3)
  await assert.rejects(push(a, first), { status: 409 })
  const writes = await Promise.allSettled([push(a, first, 3), push(a, second, 3)])
  assert.equal(writes.filter((w) => w.status === 'fulfilled').length, 1)
  assert.equal(writes.find((w) => w.status === 'rejected').reason.status, 409)
  await db.all("update leases set expires=now()-interval '1 minute' where id=$1", [a.id])
  await db.tx((tx) => reserve(tx, 'demo', { ttl: 10 }, a.agent, a.id))
  await assert.rejects(push(a, second, 4), { status: 409 })
  assert.equal((await instructions(db, a.agent))[0].intentVersion, 5)
})
test('test review follows names and assertion changes even when file counts are unchanged', () => {
  const compare = (before, after) => changes('tests/cart.test.ts', before, after).notes
  assert.match(compare('expect(total).toBe(90)', 'expect(total>0).toBe(true)')[0].kind, /equality/)
  assert.match(compare('assert.equal(x,5)', 'assert.equal(x!==null,true)')[0].kind, /equality/)
  assert.equal(
    compare("test.skip('old',fn);test('critical',fn)", "test('old',fn);\ntest.skip('critical',fn)")[0]
      .line,
    2,
  )
  assert.match(compare("test('a',fn)", "test('a',{skip:true},fn)")[0].kind, /skipped/)
  assert.deepEqual(compare("test('a',fn)", "test('a',{skip:false},fn)"), [])
  assert.deepEqual(compare("test.skip('a',fn)", "\ntest.skip('a',fn)"), [])
  assert.deepEqual(compare('expect(x>0).toBe(true)', 'expect(x).toBe(12)'), [])
  assert.match(compare("it('a',()=>assert.ok(x))", "it('b',()=>assert.ok(y))")[0].kind, /Fewer/)
})
test('test signals ignore comments and strings', () => {
  const x = changes('a.test.js', 'expect(x).toBe(3)', '// test.skip()\nexpect(x).toBeGreaterThan(1)')
  assert.equal(x.notes.length, 1)
  assert.match(x.notes[0].kind, /equality/)
  assert.equal(changes('tests/a.ts', 'assert.ok(x)', "it.skip('skipped',()=>{})").notes.length, 2)
  assert.equal(changes('a.js', 'export function f(){}', '').edits[0].op, 'remove')
})
test('inspect real branches with aliases, nested paths, parse failures and unrelated imports', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'relay-impact-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }))
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd },
    )
  const write = (p, s) => writeFileSync(join(cwd, p), s)
  const save = () => {
    git('add', '.')
    git('commit', '-qm', 'save')
  }
  git('init', '-q', '-b', 'main')
  write('cart.ts', 'export function total(n:number){return n}')
  save()
  git('switch', '-qc', 'provider')
  write('cart.ts', 'export function total(n:number,currency:string){return n}')
  save()
  git('switch', '-qc', 'consumer', 'main')
  write('checkout.ts', "import {total as sum} from './cart';\nsum(1)")
  write('other.ts', "import {total} from './other-cart'; total(2)")
  write('broken.ts', 'const =')
  save()
  const r = inspect(cwd, ['main', 'consumer', 'provider'])
  assert.equal(r.pairs[0].outcome, 'clean merge only')
  assert.deepEqual(r.cases[1].skipped, ['broken.ts'])
  assert.deepEqual(r.pairs[0].dependencies, [
    {
      provider: 'provider',
      path: 'cart.ts',
      op: 'change',
      name: 'total',
      caller: 'checkout.ts',
      line: 2,
    },
  ])
})
test('CommonJS, export aliases, and noisy tests give evidence without loading modules', () => {
  const r = changes('price.cjs', 'module.exports={price:n=>n}', 'module.exports={price:n=>n+5}')
  assert.deepEqual(
    r.edits.map((e) => e.name),
    ['default', 'price'],
  )
  const c = changes('cart.cjs', '', "const {price:sum}=require('./price');sum(5)")
  assert.equal(c.calls[0].name, 'price')
  const alias = (v) => 'const get=()=>' + v + '; export {get as fetchPrice}'
  assert.equal(changes('api.js', alias(1), alias(2)).edits[0].name, 'fetchPrice')
  assert.equal(changes('time.spec.ts', '', 'const x=Date.now()').notes[0].line, 1)
  assert.equal(changes('time.spec.ts', 'Date.now()', '// moved\nDate.now()').notes.length, 0)
})
