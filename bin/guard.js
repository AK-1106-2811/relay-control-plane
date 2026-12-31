#!/usr/bin/env node
// Opt-in pre-push hook. Read-only. Never run the test command from this process.
import { readFileSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { watchPlan } from './watch.js'

function guard() {
  const { file, refs, names, snapshot, testId } = watchPlan(process.cwd(), process.argv.slice(2))
  const updates = []
  for (const row of readFileSync(0, 'utf8').split(/\r?\n/)) {
    if (!row) continue
    const parts = row.split(' ')
    if (parts.length !== 4 || parts.some((v) => !v)) throw Error('Malformed Git pre-push input.')
    const [source, sha, remote] = parts
    const local =
      source === 'HEAD'
        ? spawnSync('git', ['symbolic-ref', '-q', 'HEAD'], {
            encoding: 'utf8',
            windowsHide: true,
          }).stdout?.trim()
        : source
    if (!refs.includes(local) && !refs.includes(remote)) continue
    if (local !== remote)
      throw Error(
        'Use matching branch names for protected pushes. Deletions and aliases are blocked: ' + remote,
      )
    updates.push({ ref: remote, sha })
  }
  if (!updates.length) return
  console.error('RELAY checking', file)
  const heads = snapshot()
  for (const { ref, sha } of updates)
    if (heads[refs.indexOf(ref)] !== sha) throw Error('Pushed tip differs from current branch: ' + ref)
  if (statSync(file).size > 1024 * 1024) throw Error('Oversized watcher report.')
  const report = JSON.parse(readFileSync(file, 'utf8'))
  if (report.testId !== testId || !Number.isFinite(Date.parse(report.checkedAt)))
    throw Error('Missing watcher evidence or a different test command.')
  if (
    !Array.isArray(report.cases) ||
    report.cases.length !== names.length ||
    new Set(heads).size !== heads.length
  )
    throw Error('Report does not cover this branch set.')
  for (const [i, name] of names.entries()) {
    const entry = report.cases[i]
    if (entry.ref !== name || entry.sha !== heads[i])
      throw Error('Missing or stale result for ' + name + ' at ' + heads[i].slice(0, 12))
    if (entry.test !== 'pass') throw Error(name + ' test: ' + entry.test)
  }
  const count = ((names.length - 1) * (names.length - 2)) / 2
  if (!Array.isArray(report.pairs) || report.pairs.length !== count)
    throw Error('Incomplete combined comparisons.')
  let index = 0
  for (let i = 1; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const pair = report.pairs[index++]
      const label = names[i] + ' + ' + names[j]
      if (JSON.stringify(pair.refs) !== JSON.stringify([names[i], names[j]]))
        throw Error('Missing combined evidence for ' + label)
      if (pair.outcome !== 'pass') throw Error(label + ': ' + pair.outcome)
    }
  }
  if (report.outcome !== 'pair tests passed' || report.runs !== names.length + count)
    throw Error('Expected a complete passing test run.')
  console.error('RELAY verified', report.runs, 'tests from', report.checkedAt)
}

try {
  guard()
} catch (err) {
  console.error('RELAY stopped push.', err.message)
  console.error(
    'Check the watcher terminal. Rerun bin/watch.js --once with the configured branches and test, then retry.',
  )
  process.exitCode = 1
}
