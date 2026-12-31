#!/usr/bin/env node
// Local CLI only. Never consume a branch list or command from a webhook.
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { inspect } from './inspect.js'

const usage =
  'Usage: node bin/watch.js [--once] [--report] --trust-local BASE A B [C D E] --trusted-test COMMAND [ARGS...]'

export async function sendSummary(report, env = process.env) {
  const url = new URL(env.RELAY_URL)
  if (
    !env.RELAY_TOKEN ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    )
  )
    throw Error('Set RELAY_TOKEN and a trusted HTTPS RELAY_URL origin for --report.')
  const [base, ...topics] = report.cases
  const response = await fetch(url.origin + '/v1/comparisons', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: { authorization: 'Bearer ' + env.RELAY_TOKEN, 'content-type': 'application/json' },
    body: JSON.stringify({
      base: base.sha,
      test: base.test,
      topics: topics.map(({ ref, sha, test }) => ({ branch: ref, sha, test })),
      outcomes: report.pairs.map((pair) => pair.outcome),
    }),
  })
  if (!response.ok || (await response.json()).ok !== true)
    throw Error(
      'Report rejected (' + response.status + '). Check the agent key and active topic branches.',
    )
}

export function watchPlan(cwd, args) {
  const separator = args.indexOf('--trusted-test')
  const names = args.slice(1, separator)
  const command = args.slice(separator + 1)
  if (
    args[0] !== '--trust-local' ||
    separator < 4 ||
    names.length > 6 ||
    new Set(names).size !== names.length ||
    !command[0] ||
    names.some(
      (name) =>
        !/^[a-zA-Z0-9_][a-zA-Z0-9_.\/-]{0,199}$/.test(name) ||
        /^(?:HEAD$|[a-f0-9]{7,64}$|(?:refs|origin|remotes|pull|tags)\/)/i.test(name),
    )
  )
    throw Error(usage)
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|RELAY_)/i.test(k)))
  const git = (...argv) =>
    execFileSync('git', argv, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim()
  const file = join(git('rev-parse', '--path-format=absolute', '--git-common-dir'), 'relay-watch.json')
  const refs = names.map((name) => 'refs/heads/' + name)
  function snapshot() {
    const rows = git('for-each-ref', '--format=%(refname) %(objectname) %(symref)', ...refs).split(
      /\r?\n/,
    )
    const heads = new Map()
    for (const row of rows) {
      const [ref, sha, symbolic] = row.split(' ')
      if (!symbolic && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha)) heads.set(ref, sha)
    }
    return refs.map((ref) => {
      if (!heads.has(ref)) throw Error('Expected a direct local branch: ' + ref)
      return heads.get(ref)
    })
  }
  const testId = createHash('sha256').update(JSON.stringify(command)).digest('hex')
  return { file, names, refs, command, testId, snapshot }
}

export function createWatcher(cwd, args) {
  const { file, names, command, testId, snapshot } = watchPlan(cwd, args)
  let previous
  return function poll() {
    const heads = snapshot()
    const fingerprint = heads.join(' ')
    if (fingerprint === previous) return
    // Pin each commit before handing it to Git. A moving branch cannot change a running test.
    const report = inspect(cwd, [...heads, '--trusted-test', ...command])
    if (snapshot().join(' ') !== fingerprint) throw Error('Branches moved during tests. Rerun required.')
    const labels = new Map(heads.map((sha, i) => [sha, names[i]]))
    for (const entry of report.cases) entry.ref = labels.get(entry.ref)
    for (const pair of report.pairs) {
      pair.refs = pair.refs.map((sha) => labels.get(sha))
      for (const edge of pair.dependencies) edge.provider = labels.get(edge.provider)
    }
    report.checkedAt = new Date().toISOString()
    report.testId = testId
    const json = JSON.stringify(report, null, 2) + '\n'
    if (
      Buffer.byteLength(json) > 1024 * 1024 ||
      report.cases.some((c) => c.notes?.length > 300) ||
      report.pairs.some((p) => p.paths?.length > 1000)
    )
      throw Error(
        'Comparison exceeds Conflicts import limits. Select fewer branches or smaller changes.',
      )
    const temp = file + '.' + randomUUID()
    try {
      writeFileSync(temp, json, { flag: 'wx', mode: 0o600, flush: true })
      renameSync(temp, file)
    } finally {
      rmSync(temp, { force: true })
    }
    previous = fingerprint
    console.log(report.checkedAt, report.outcome, '(' + report.runs + ' tests)', file)
    for (const entry of report.cases) {
      if (entry.test === 'fail') console.log(entry.ref, 'failed alone')
      for (const note of entry.notes || []) console.log(entry.ref, note.path, note.kind)
    }
    for (const pair of report.pairs)
      console.log(pair.refs.join(' + '), pair.outcome, pair.dependencies.length, 'dependency links')
    return report
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync.native(process.argv[1])).href) {
  const args = process.argv.slice(2)
  const once = args[0] === '--once'
  if (once) args.shift()
  const upload = args[0] === '--report'
  if (upload) args.shift()
  try {
    const poll = createWatcher(process.cwd(), args)
    let pending
    async function tick() {
      try {
        const report = poll()
        if (once && ['investigate', 'base failed'].includes(report.outcome)) process.exitCode = 1
        if (upload) {
          pending = report || pending
          if (pending) {
            await sendSummary(pending)
            console.log('Sent comparison summary to Relay.')
            pending = undefined
          }
        }
      } catch (err) {
        console.error(pending ? 'Report delivery pending.' : 'No new report.', err.message)
        if (once) process.exitCode = 2
      }
      if (!once) setTimeout(tick, 10000)
    }
    await tick()
  } catch (err) {
    console.error(err.message)
    process.exitCode = 2
  }
}
