// Generate the same branches and supply exactly the same Python check to both tools.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, realpathSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { localReview } from '../server/core.js'
import { compare } from '../bin/compare.js'

assert(process.argv[2], 'Supply the Radar executable')
const radar = resolve(process.argv[2])
process.env.PYTHONDONTWRITEBYTECODE = '1'
const py = process.argv[3] || 'python'
const identity = 'def checkout(n): return n'
const charge = 'def payment(n): return n'
const base = { 'cart.py': identity, 'pay.py': charge }
const price = 'from cart import checkout\nfrom pay import payment\nassert payment(checkout(100)) >= 90'
const helper = 'def clamp(n):\n    return max(0, n)'
const sql = 'db/migration/'
const cases = [
  ['discount', true, base, { 'cart.py': identity + ' * 0.9' }, { 'pay.py': charge + ' * 0.9' }, price],
  [
    'signature',
    true,
    { 'service.py': 'def parse(n): return int(n)', 'client.py': 'value = 3' },
    { 'service.py': 'def parse(n, fallback): return int(n)' },
    { 'client.py': 'from service import parse\nvalue = parse("3")' },
    'from client import value\nassert value == 3',
  ],
  [
    'budget',
    true,
    { 'price.py': 'unit = 1', 'order.py': 'count = 1' },
    { 'price.py': 'unit = 2' },
    { 'order.py': 'count = 2' },
    'from price import unit\nfrom order import count\nassert unit * count <= 2',
  ],
  [
    'migration',
    true,
    { [sql + 'V1__init.sql']: 'CREATE TABLE sales (id INT);' },
    { [sql + 'V2__tax.sql']: 'ALTER TABLE sales ADD tax INT;' },
    { [sql + 'V2__fee.sql']: 'ALTER TABLE sales ADD fee INT;' },
    'from pathlib import Path\nversions = [p.name.split("__")[0] for p in Path("db/migration").glob("V*.sql")]\nassert len(versions) == len(set(versions))',
  ],
  [
    'helper',
    false,
    {},
    { 'a.py': helper },
    { 'b.py': helper },
    'from pathlib import Path\nfor name in ("a.py","b.py"):\n    if Path(name).exists():\n        assert __import__(name[0]).clamp(-1) == 0',
  ],
  [
    'safe',
    false,
    base,
    { 'cart.py': identity + ' * 0.9' },
    { 'pay.py': 'def payment(n): return round(n, 2)' },
    price,
  ],
  [
    'lookalike',
    false,
    {},
    { 'retail.py': 'def discount(n): return n * 0.9' },
    { 'wholesale.py': 'def discount(n): return n * 0.8' },
    'from pathlib import Path\nfor channel,expected in [("retail",90),("wholesale",80)]:\n    if Path(channel+".py").exists():\n        assert __import__(channel).discount(100) == expected',
  ],
]
mkdirSync('tmp', { recursive: true })
const out = realpathSync.native(mkdtempSync(resolve('tmp/branches-')))
console.log(out)
const selection = process.argv.slice(4)
assert(selection.every((id) => cases.some(([name]) => name === id)))
for (const [name, fail, initial, left, right, test] of cases) {
  if (selection.length && !selection.includes(name)) continue
  const cwd = join(out, name)
  mkdirSync(cwd)
  const run = (cmd, args, ok = [0]) => {
    const p = spawnSync(cmd, args, {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 240000,
      maxBuffer: 8e6,
    })
    if (p.error || !ok.includes(p.status))
      throw Error([cmd, ...args, p.error, p.stderr, p.stdout.slice(0, 400)].join(' '))
    return { status: p.status, out: p.stdout.trim(), err: p.stderr.trim() }
  }
  const git = (...args) => run('git', args).out
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Trial')
  git('config', 'user.email', 'trial@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  git('config', 'core.autocrlf', 'false')
  const save = (ref, files) => {
    if (ref !== 'main') git('switch', '-qc', ref, 'main')
    for (const [path, body] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true })
      writeFileSync(join(cwd, path), body + '\n')
    }
    git('add', '.')
    git('commit', '-qm', ref)
  }
  const unit =
    'import unittest\nclass Pair(unittest.TestCase):\n    def test_pair(self):\n        ' +
    test.replaceAll('\n', '\n        ')
  save('main', { ...initial, 'test_pair.py': unit })
  save('blue', left)
  save('gold', right)
  const tree = git('merge-tree', '--write-tree', 'blue', 'gold')
  const rev = git('commit-tree', tree, '-p', 'blue', '-p', 'gold', '-m', 'pair')
  const args = ['-m', 'unittest', 'test_pair']
  const controls = []
  for (const ref of ['main', 'blue', 'gold', rev]) {
    git('switch', '-q', '--detach', ref)
    const result = run(py, args, [0, 1])
    assert.equal(result.status, Number(ref === rev && fail), name + ' ' + result.err)
    if (result.status)
      assert.match(result.err, name === 'signature' ? /missing .*fallback/ : /AssertionError/)
    controls.push(result)
  }
  git('switch', '-q', 'main')
  const proposal = (ref, number, files) => ({
    pr: { number },
    files: Object.keys(files).map((filename) => {
      const diff = git('diff', '--no-color', 'main', ref, '--', filename)
      const patch = diff.slice(diff.indexOf('@@'))
      return {
        filename,
        patch,
        status: filename in initial ? 'modified' : 'added',
        additions: (patch.match(/^\+/gm) || []).length,
        deletions: (patch.match(/^-/gm) || []).length,
      }
    }),
  })
  const a = proposal('blue', 1, left),
    b = proposal('gold', 2, right)
  const review = [localReview(a, [b]), localReview(b, [a])]
  const relay = compare(cwd, ['main', 'blue', 'gold', '--trusted-test', py, ...args])
  const scan = ['merge-check', '--base', 'main', '--branches', 'blue,gold', '--json']
  const radarCheck = (...extra) => {
    const r = run(radar, [...scan, ...extra], [0, 1, 2, 3])
    return { ...r, out: JSON.parse(r.out) }
  }
  const gate = run(radar, ['gate', 'blue', 'gold', '--base', 'main', '--json'], [0, 1, 2, 3])
  const staticCheck = { ...gate, out: JSON.parse(gate.out) }
  const executed = radarCheck('--verify', '--allow-execution', '--', py, ...args)
  const result = { name, fail, tree, controls, review, relay, staticCheck, executed }
  writeFileSync(join(out, name + '.json'), JSON.stringify(result, null, 2))
  for (const r of [staticCheck, executed]) assert(!r.out.error, JSON.stringify(r.out))
  console.log(
    name,
    review.map((x) => x.status),
    relay.pairs[0].outcome,
    staticCheck.status,
    executed.status,
  )
}
