// Build the offline walkthrough using only this script's own disposable Git fixtures.
// Run from the relay root with node tests/login-lab.mjs (Git >= 2.38).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { connect, enqueue } from '../server/db.js'
import { register } from '../server/github.js'
import { addAgent, reserve } from '../server/leases.js'
import { decide, instructions, resume } from '../server/conflicts.js'
import { runOne } from '../server/worker.js'

const cwd = mkdtempSync(join(tmpdir(), 'relay-login-'))
function git(...args) {
  return execFileSync(
    'git',
    [
      '-c',
      'user.name=Relay lab',
      '-c',
      'user.email=lab@example.invalid',
      '-c',
      'commit.gpgSign=false',
      '-c',
      'core.hooksPath=disabled-hooks',
      '-c',
      'core.autocrlf=false',
      ...args,
    ],
    { cwd, encoding: 'utf8' },
  ).trim()
}
const files = ['screen.json', 'policy.json']
const password = 'password + code',
  link = 'email link'
const write = (i, data) => writeFileSync(join(cwd, files[i]), JSON.stringify(data) + '\n')
const read = (sha, i) => JSON.parse(git('show', sha + ':' + files[i]))
const contract = (sha) => ({ ...read(sha, 0), ...read(sha, 1) })
const db = await connect()
try {
  const id = '701'
  await register(db, { id, name: 'offline/login', installation: '7', branch: 'main' })
  git('init', '--quiet', '-b', 'main')
  write(0, { offers: password })
  write(1, { accepts: [link, password] })
  git('add', ...files)
  git('commit', '--quiet', '-m', 'Original sign-in')
  const base = git('rev-parse', 'HEAD')
  const data = { base: contract(base), versions: [], reviews: {} }
  const prs = [],
    agents = [],
    changes = [],
    issues = []
  for (const i of [0, 1]) {
    const agent = await addAgent(db, id, { name: i ? 'Birch' : 'Atlas' })
    agents.push(agent)
    const issue = {
      number: i + 1,
      title: i
        ? 'Require password and code for every login'
        : 'Replace the sign-in form with an email link',
      state: 'open',
    }
    issues.push(issue)
    const { lease } = await db.tx((t) =>
      reserve(t, id, { issue: issue.number, paths: [files[i]] }, agent.id),
    )
    assert.ok(lease)
    git('switch', '--quiet', '-c', lease.branch, base)
    write(i, i ? { accepts: [password] } : { offers: link })
    git('commit', '--quiet', '-am', issue.title)
    const sha = git('rev-parse', 'HEAD')
    const diff = git('diff', '--no-ext-diff', '--no-textconv', base, sha, '--', files[i])
    changes.push({
      filename: files[i],
      patch: diff.slice(diff.indexOf('@@')),
      status: 'modified',
      additions: 1,
      deletions: 1,
    })
    prs.push({
      number: 101 + i,
      title: issue.title,
      state: 'open',
      draft: false,
      body: 'Fixes #' + issue.number,
      head: { ref: lease.branch, sha, repo: { id: 701 } },
      base: { ref: 'main', sha: base, repo: { id: 701 } },
      changed_files: 1,
    })
    data.versions.push(contract(sha))
  }
  const tree = git('merge-tree', '--write-tree', prs[0].head.sha, prs[1].head.sha)
  data.versions.push(contract(tree))
  data.tree = tree.slice(0, 10)
  assert.deepEqual(
    data.versions.map((v) => v.accepts.includes(v.offers)),
    [true, true, false],
  )
  // Test-specific verifier, derived from the actual diff. No PR code is executed.
  function compare({ target, issue, peers }) {
    const config = (p) =>
      JSON.parse(
        p.files[0].patch
          .split('\n')
          .find((l) => l.startsWith('+'))
          .slice(1),
      )
    const single = { ...data.base, ...config(target) }
    const valid =
      issue.number === 1
        ? single.offers === link
        : single.accepts.length === 1 && single.accepts[0] === password
    return {
      spec: valid ? 'pass' : 'fail',
      reason: issue.title,
      peers: peers.map((p) => {
        const both = { ...single, ...config(p) }
        assert.deepEqual(both, data.versions[2])
        const ok = both.accepts.includes(both.offers)
        return {
          number: p.number,
          relation: ok ? 'independent' : 'contradiction',
          evidence:
            'The screen offers ' +
            both.offers +
            ' but the server requires ' +
            both.accepts.join(' or ') +
            '.',
        }
      }),
    }
  }
  let open = []
  const checks = []
  const fakeGitHub = async () => async (path, method, body) => {
    if (path.startsWith('/pulls?')) return open
    if (path.startsWith('/issues/')) return issues[Number(path.split('/')[2]) - 1]
    if (path.startsWith('/pulls/')) {
      const i = Number(path.split('/')[2]) - 101
      return path.includes('/files') ? [changes[i]] : prs[i]
    }
    if (path === '/check-runs') return { id: checks.push(body) }
    if (method === 'PATCH' && path.startsWith('/check-runs/'))
      return Object.assign(checks[Number(path.split('/')[2]) - 1], body)
    throw Error(path)
  }
  async function run(key, indices, expected) {
    open = indices.map((i) => prs[i])
    await enqueue(db, id)
    await db.all('update jobs set due=now()')
    await runOne(db, fakeGitHub, compare)
    assert.equal((await db.all('select 1 from jobs')).length, 0)
    const rows = await db.all('select num,status,detail from pulls order by num')
    assert.deepEqual(
      rows.map((r) => r.status),
      expected,
    )
    data.reviews[key] = []
    for (const r of rows) {
      const check = checks[r.detail.check - 1]
      const action = (await instructions(db, agents[r.num - 101].id)).find((x) => x.num === r.num).action
      assert.equal(check.conclusion, r.status === 'Verified' ? 'success' : 'failure')
      data.reviews[key].push({ number: r.num, status: r.status, action, check: check.conclusion })
    }
    console.log(key, JSON.stringify(data.reviews[key]))
  }
  await run('a', [0], ['Verified'])
  await run('b', [1], ['Verified'])
  await run('both', [0, 1], ['Overlap', 'Overlap'])
  assert.ok(data.reviews.both.every((r) => r.action === 'COORDINATE'))
  for (const keep of [0, 1]) {
    const pause = 1 - keep
    await db.tx((t) =>
      decide(
        t,
        id,
        {
          keep: 101 + keep,
          pause: 101 + pause,
          keepSha: prs[keep].head.sha,
          pauseSha: prs[pause].head.sha,
        },
        'Lab',
      ),
    )
    const name = keep ? 'B' : 'A'
    await run('pause' + name, [0, 1], keep ? ['Blocked', 'Overlap'] : ['Overlap', 'Blocked'])
    assert.equal(data.reviews['pause' + name][pause].action, 'STOP')
    const hold = await db.one('select pause_id from holds where repo=$1 and num=$2', [id, 101 + pause])
    await db.tx((t) => resume(t, id, 101 + pause, 'Lab', hold.pause_id))
    await run('withdraw' + name, [keep], ['Verified'])
    if (!keep) await run('both', [0, 1], ['Overlap', 'Overlap'])
  }
  const html = readFileSync('tests/login-template.html', 'utf8').replace(
    '/*FIXTURE*/null',
    JSON.stringify(data).replaceAll('<', '\\u003c'),
  )
  const [, script] = html.match(/<script>([\s\S]+?)<\/script>/)
  writeFileSync('public/login-lab.js', script)
  writeFileSync(
    'public/login-lab.html',
    html
      .replace("script-src 'unsafe-inline'", "script-src 'self'")
      .replace('<script>' + script + '</script>', '<script src="./login-lab.js"></script>'),
  )
  if (process.argv.includes('--offline')) writeFileSync('Relay-login-lab.html', html)
  console.log('Git merged cleanly. Session results: pass, pass, fail. Both resolutions passed.')
} finally {
  await db.close()
}
