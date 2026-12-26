import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compare } from '../bin/compare.js'

test('real Git branches apply a discount twice despite passing alone and merging cleanly', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'relay-cart-'))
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
        '-c',
        'core.autocrlf=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim()
  const write = (file, content) => writeFileSync(join(cwd, file), content + '\n')
  const save = (name) => {
    git('add', '.')
    git('commit', '-qm', name)
  }
  git('init', '-q', '-b', 'main')
  write('payment.cjs', 'module.exports = n => n')
  write('checkout.cjs', 'module.exports = n => n')
  write(
    'check.cjs',
    `const price = require('./payment.cjs')(require('./checkout.cjs')(100))
 if(price < 90) {console.error('Price below 90:', price);process.exitCode=1}`,
  )
  save('base')
  function branch(name, file, body) {
    git('switch', '-qc', name, 'main')
    write(file, body)
    save(name)
  }
  branch('payment', 'payment.cjs', 'module.exports = n => n * 0.9')
  branch('checkout', 'checkout.cjs', 'module.exports = n => n - n / 10')
  branch('docs', 'guide.md', 'Guide')
  branch('other', 'payment.cjs', 'module.exports = n => n - 5')
  branch('broken', 'checkout.cjs', 'module.exports = n => 0')
  write('guide.md', 'Local work')
  const before = git('status', '--porcelain')
  const head = git('rev-parse', 'HEAD')
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL('../bin/compare.js', import.meta.url)), ...args],
      { cwd, encoding: 'utf8' },
    )
  const refs = ['main', 'payment', 'checkout', 'docs']
  const cmd = ['--trusted-test', process.execPath, 'check.cjs']
  const clean = run(...refs)
  assert.equal(clean.status, 0, clean.stderr)
  assert.equal(JSON.parse(clean.stdout).runs, 0)
  const trial = run(...refs, ...cmd)
  assert.equal(trial.status, 1, trial.stderr)
  const result = JSON.parse(trial.stdout)
  assert.equal(result.runs, 8)
  assert.ok(result.cases.every((x) => x.test === 'pass'))
  assert.deepEqual(
    result.pairs.map((x) => x.outcome),
    ['failed together twice', 'pass', 'pass'],
  )
  assert.match(trial.stderr, /Price below 90: 81/)
  const quick = run('--screen', ...refs, ...cmd)
  assert.equal(quick.status, 1)
  const screened = JSON.parse(quick.stdout)
  assert.deepEqual(screened.pairs, result.pairs)
  assert.equal(screened.runs, 7)
  assert.equal(screened.cases.at(-1).test, 'not run')
  const good = run('--screen', 'main', 'payment', 'docs', ...cmd)
  assert.equal(good.status, 0)
  assert.equal(JSON.parse(good.stdout).runs, 1)
  assert.throws(() => compare(cwd, ['--screen', ...refs]), /Usage/)
  console.log(JSON.stringify(result.pairs))
  const conflict = compare(cwd, ['main', 'payment', 'other'])
  assert.deepEqual(conflict.pairs[0].paths, ['payment.cjs'])
  const bad = run('main', 'checkout', 'broken', ...cmd)
  assert.equal(JSON.parse(bad.stdout).cases.at(-1).test, 'fail')
  const individual = run('main', 'payment', 'broken', ...cmd)
  assert.equal(JSON.parse(individual.stdout).pairs[0].outcome, 'individual check failed')
  assert.throws(() => compare(cwd, ['main', 'docs', 'docs']), /distinct/)
  assert.throws(() => compare(cwd, ['payment', 'docs', 'checkout']), /ancestor/)
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(git('status', '--porcelain'), before)
  assert.match(readFileSync(join(cwd, 'guide.md'), 'utf8'), /Local work/)
})
