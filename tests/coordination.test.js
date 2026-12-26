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
test('only live owned plans contribute to user and agent advice', async (t) => {
  const db = await connect()
  t.after(() => db.close())
  await seed(db)
  const make = async (n) => {
    const agent = await addAgent(db, 'demo', { name: 'Worker ' + n })
    return (await db.tx((tx) => reserve(tx, 'demo', { issue: n, paths: [n + '.js'] }, agent.id))).lease
  }
  const a = await make(111),
    b = await make(112)
  const put = (l, claims, owner = l.agent) => db.tx((tx) => publish(tx, 'demo', owner, l.id, { claims }))
  await assert.rejects(put(a, [], b.agent), { status: 404 })
  await assert.rejects(put(a, [claim('x'), claim('x', 'remove')]), { status: 400 })
  await assert.rejects(put(a, [claim('../bad')]))
  await put(a, [claim('users', 'remove')])
  assert.equal((await put(b, [claim('users.email')])).alerts[0].issue, 111)
  assert.equal((await instructions(db, a.agent))[0].alerts[0].issue, 112)
  assert.equal((await snapshot(db, 'demo')).leases.find((l) => l.id === a.id).alerts.length, 1)
  const check = () => checkWork(db, b.agent, b.id, { branch: b.branch, paths: b.paths })
  assert.equal((await check()).alerts.length, 1)
  await put(a, [])
  assert.equal((await check()).alerts.length, 0)
  await put(a, [claim('users', 'change')])
  await db.tx((tx) => release(tx, 'demo', a.id, a.agent))
  assert.equal((await check()).alerts.length, 0)
  await assert.rejects(put(a, []), { status: 404 })
  await db.all("update leases set expires=now()-interval '1 minute' where id=$1", [b.id])
  await assert.rejects(put(b, []), { status: 404 })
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
