#!/usr/bin/env node
// Local diagnosis only. Never executed by the web service or a GitHub event.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const usage =
  'Usage: node bin/compare.js BASE BRANCH_A BRANCH_B [up to 5 branches] [--trusted-test node --test]'
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')),
)
function git(cwd, args, allowConflict = false) {
  const p = spawnSync('git', args, {
    cwd,
    env: { ...gitEnv, GIT_TERMINAL_PROMPT: '0' },
    encoding: 'utf8',
    timeout: 60000,
    windowsHide: true,
  })
  if (p.error || (p.status !== 0 && !(allowConflict && p.status === 1)))
    throw Error(p.error?.message || p.stderr.trim() || 'Git operation failed')
  return { code: p.status, out: p.stdout.trim() }
}

export function compare(cwd, argv) {
  const separator = argv.indexOf('--trusted-test')
  const refs = separator < 0 ? argv : argv.slice(0, separator)
  const command = separator < 0 ? [] : argv.slice(separator + 1)
  if (
    refs.length < 3 ||
    refs.length > 6 ||
    refs.some((r) => !r || r.startsWith('-')) ||
    (separator >= 0 && !command.length)
  )
    throw Error(usage)
  const source = git(cwd, ['rev-parse', '--show-toplevel']).out
  const revisions = refs.map((ref) => ({
    ref,
    sha: git(cwd, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']).out,
  }))
  if (new Set(revisions.map((r) => r.sha)).size !== refs.length)
    throw Error('Choose distinct commits for the base and each branch.')
  const [base, ...branches] = revisions
  for (const b of branches) {
    if (git(cwd, ['merge-base', base.sha, b.sha]).out !== base.sha)
      throw Error('Choose a common ancestor as the base. ' + b.ref + ' does not include it.')
  }
  const cases = [],
    pairs = []
  let runs = 0
  const root = mkdtempSync(join(tmpdir(), 'relay-pairs-'))
  try {
    const repo = join(root, 'objects')
    // Shared clones read local Git objects, never the working directory or untracked files.
    const clone = (from, to) =>
      git(root, ['clone', '--quiet', '--shared', '--no-checkout', '--', from, to])
    clone(source, repo)
    function check(rev, label) {
      if (!command.length) return 'not run'
      console.error('Checking ' + label)
      const dir = join(root, 'case-' + ++runs)
      clone(repo, dir)
      try {
        git(dir, ['checkout', '--quiet', '--detach', rev])
        const p = spawnSync(command[0], command.slice(1), {
          cwd: dir,
          env: gitEnv,
          windowsHide: true,
          stdio: ['ignore', 2, 2],
          timeout: 120000,
          killSignal: 'SIGKILL',
        })
        if (p.error || p.signal || p.status === null)
          throw Error('Test did not finish: ' + (p.error?.message || p.signal || 'unknown error'))
        return p.status === 0 ? 'pass' : 'fail'
      } finally {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
      }
    }
    function control(entry) {
      const test = check(entry.sha, entry.ref)
      cases.push({ ...entry, test })
      return test
    }
    const baseline = control(base)
    if (baseline === 'fail') return { cases, pairs, runs, outcome: 'base failed' }
    const results = branches.map(control)
    for (const [i, a] of branches.entries())
      for (let j = i + 1; j < branches.length; j++) {
        const b = branches[j]
        const pair = { refs: [a.ref, b.ref] }
        pairs.push(pair)
        if (git(repo, ['merge-base', '--all', a.sha, b.sha]).out !== base.sha) {
          pair.outcome = 'different merge base'
          continue
        }
        const merge = git(
          repo,
          ['merge-tree', '--write-tree', '--name-only', '--no-messages', a.sha, b.sha],
          true,
        )
        const [tree, ...paths] = merge.out.split(/\r?\n/)
        if (merge.code) {
          pair.outcome = 'merge conflict'
          pair.paths = paths
          continue
        }
        if (!command.length) {
          pair.outcome = 'clean merge only'
          continue
        }
        if (results[i] !== 'pass' || results[j] !== 'pass') {
          pair.outcome = 'individual check failed'
          continue
        }
        const rev = git(repo, [
          '-c',
          'user.name=RELAY',
          '-c',
          'user.email=relay@example.invalid',
          'commit-tree',
          tree,
          '-p',
          a.sha,
          '-p',
          b.sha,
          '-m',
          'Temporary pair check',
        ]).out
        const label = pair.refs.join(' + ')
        pair.outcome =
          check(rev, label) === 'pass'
            ? 'pass'
            : check(rev, label + ' (repeat)') === 'pass'
              ? 'inconsistent test'
              : 'failed together twice'
      }
    const outcome = pairs.some((p) => !['pass', 'clean merge only'].includes(p.outcome))
      ? 'investigate'
      : command.length
        ? 'pair tests passed'
        : 'merge checks only'
    return { cases, pairs, runs, outcome }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync.native(process.argv[1])).href) {
  try {
    const result = compare(process.cwd(), process.argv.slice(2))
    console.log(JSON.stringify(result, null, 2))
    if (['investigate', 'base failed'].includes(result.outcome)) process.exitCode = 1
  } catch (e) {
    console.error(e.message)
    process.exitCode = 2
  }
}
