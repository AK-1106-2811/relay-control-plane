// Reproduce the film's example without sending mail or accessing an existing repository.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { compare } from '../../bin/compare.js'

test('one order produces two receipts only when both changes are combined', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'relay-receipts-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }))
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Film test', '-c', 'user.email=film@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args,
  ], { cwd, windowsHide: true })
  const write = (name, data) => writeFileSync(join(cwd, name), data + '\n')
  const save = message => {
    git('add', '.')
    git('commit', '-qm', message)
  }
  git('init', '-q', '-b', 'main')
  const stages = ['checkout', 'payments']
  for (const stage of stages) write(stage + '.ts', 'export default function run() {}')
  // The original follow-up job sends a receipt if neither stage has already sent it.
  write('order.mjs', `import checkout from './checkout.ts'
import payments from './payments.ts'
const inbox = []
const order = { id: 1042 }
const sendReceipt = order => inbox.push(order.id)
checkout(order, sendReceipt)
payments(order, sendReceipt)
if (!inbox.length) sendReceipt(order)
const sent = inbox.length
console.error('Order #1042, receipts:', sent)
if (!(process.argv[2] === 'weak' ? sent > 0 : sent === 1)) process.exitCode = 1`)
  save('Send one receipt after payment')
  for (const stage of stages) {
    git('switch', '-qc', stage, 'main')
    write(stage + '.ts', 'export default function run(order, sendReceipt) { sendReceipt(order) }')
    save('Send the receipt during ' + stage)
  }
  const run = mode => compare(cwd, ['main', ...stages, '--trusted-test', process.execPath, 'order.mjs', mode])
  const strict = run('strict')
  assert.deepEqual(strict.cases.map(c => c.test), ['pass', 'pass', 'pass'])
  assert.equal(strict.pairs[0].outcome, 'failed together twice')
  const weak = run('weak')
  assert.equal(weak.pairs[0].outcome, 'pass')
})
