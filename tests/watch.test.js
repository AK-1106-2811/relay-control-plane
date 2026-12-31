import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWatcher } from '../bin/watch.js'

test('local watch pins direct branches, detects a failing pair and retests a changed head', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'relay-watch-'))
  t.after(() => rmSync(cwd, { force: true, recursive: true, maxRetries: 3 }))
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim()
  const save = (path, content) => {
    writeFileSync(join(cwd, path), content + '\n')
    git('add', path)
    git('commit', '-qm', path)
  }
  git('init', '-qb', 'base')
  save(
    'check.cjs',
    `const fs=require('node:fs')
const values=['a.cjs','b.cjs'].filter(f=>fs.existsSync(f)).map(f=>require('./'+f)(100))
if (process.argv[2] !== 'one argument' || new Set(values).size>1) process.exit(1)`,
  )
  git('switch', '-qc', 'a')
  save('a.cjs', 'module.exports=x=>x*0.9')
  git('switch', '-qc', 'team/b', 'base')
  save('b.cjs', 'module.exports=x=>x*0.8')
  const command = ['--trusted-test', 'node', 'check.cjs', 'one argument']
  const args = ['--trust-local', 'base', 'a', 'team/b', ...command]
  assert.throws(() => createWatcher(cwd, args.slice(1)), /Usage/)
  assert.throws(() => createWatcher(cwd, args.slice(0, 4)), /Usage/)
  git('tag', 'tagged')
  git('symbolic-ref', 'refs/heads/alias', 'refs/heads/team/b')
  for (const ref of [
    'HEAD',
    'origin/topic',
    'refs/pull/1/head',
    'tagged',
    'alias',
    'a~1',
    git('rev-parse', 'HEAD'),
  ])
    assert.throws(
      () => createWatcher(cwd, ['--trust-local', 'base', 'a', ref, ...command])(),
      /Usage|direct local branch/,
    )
  git('symbolic-ref', '--delete', 'refs/heads/alias')
  const reportFile = join(cwd, '.git', 'relay-watch.json')
  const read = () => JSON.parse(readFileSync(reportFile, 'utf8'))
  const guard = fileURLToPath(new URL('../bin/guard.js', import.meta.url))
  const sink = join(cwd, '.git', 'disposable.git')
  const hooks = join(cwd, '.git', 'test-hooks')
  mkdirSync(hooks)
  git('init', '--bare', '-q', sink)
  const quote = (s) => "'" + s.replaceAll('\\', '/').replaceAll("'", "'\\''") + "'"
  const hookArgs = [process.execPath, guard, ...args].map(quote).join(' ')
  writeFileSync(join(hooks, 'pre-push'), '#!/bin/sh\nexec ' + hookArgs + '\n', { mode: 0o755 })
  const push = (...specs) =>
    spawnSync('git', ['-c', 'core.hooksPath=' + hooks, 'push', sink, ...specs], {
      cwd,
      encoding: 'utf8',
    })
  const blocked = (pattern, ...specs) => {
    const result = push(...specs)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, pattern)
  }
  blocked(/RELAY stopped push.*ENOENT/, 'team/b')
  git('branch', 'unrelated', 'base')
  const unrelated = push('unrelated')
  assert.equal(unrelated.status, 0, unrelated.stderr)
  const poll = createWatcher(cwd, args)
  const first = poll()
  assert.deepEqual(read(), first)
  assert.equal(first.runs, 5)
  assert.deepEqual(first.pairs[0].refs, ['a', 'team/b'])
  assert.equal(first.pairs[0].outcome, 'failed together twice')
  blocked(/a \+ team\/b: failed together twice/, 'team/b')
  assert.equal(poll(), undefined)
  save('b.cjs', 'module.exports=x=>x*0.9')
  blocked(/stale result for team\/b/, 'a')
  const second = poll()
  assert.equal(second.pairs[0].outcome, 'pass')
  assert.equal(read().cases[2].sha, git('rev-parse', 'HEAD'))
  assert.equal(git('status', '--porcelain'), '')
  const probe = (body, pattern) => {
    writeFileSync(reportFile, JSON.stringify(body))
    const input = 'refs/heads/a ' + git('rev-parse', 'a') + ' refs/heads/a ' + '0'.repeat(40) + '\n'
    const result = spawnSync(process.execPath, [guard, ...args], { cwd, input, encoding: 'utf8' })
    assert.equal(result.status, 1)
    assert.match(result.stderr, pattern)
  }
  probe({ ...second, pairs: [] }, /Incomplete combined comparisons/)
  probe({ ...second, testId: 'other' }, /different test command/)
  probe({ ...second, cases: second.cases.map((c) => ({ ...c, test: 'not run' })) }, /not run/)
  writeFileSync(reportFile, JSON.stringify(second))
  blocked(/matching branch names/, 'unrelated:refs/heads/a')
  const good = push('a', 'team/b')
  assert.equal(good.status, 0, good.stderr)
  assert.match(good.stderr, /RELAY verified 4 tests/)
  assert.equal(git('--git-dir=' + sink, 'rev-parse', 'team/b'), second.cases[2].sha)
  git('branch', '-D', 'a')
  const once = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../bin/watch.js', import.meta.url)), '--once', ...args],
    { cwd, encoding: 'utf8' },
  )
  assert.equal(once.status, 2, once.stderr)
  assert.match(once.stderr, /direct local branch/)
  assert.deepEqual(read(), second)
})
