import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { application } from '../server/app.js'
import { connect, hash, enqueue } from './database.js'
import { addAgent, reserve } from '../server/leases.js'
import { runOne } from '../server/worker.js'
import { repositoryRole } from '../server/github.js'
import { localReview, validateProvider, provider } from '../server/core.js'

const file = (filename, text) => ({
  filename,
  patch: '@@ -0,0 +1 @@\n+' + text,
  status: 'added',
  additions: 1,
  deletions: 0,
})
test('local checks compare edits across files and follow renames with bounded annotations', () => {
  const target = { files: [{ ...file('docs/now', 'Original'), previous_filename: 'Docs/Before' }] }
  const peers = Array.from({ length: 54 }, (_, i) => ({
    pr: { number: i + 1 },
    files: [i ? file('docs/before', 'Different') : file('other', 'Original')],
  }))
  const report = localReview(target, peers)
  assert.equal(report.status, 'Overlap')
  assert.equal(report.annotations.length, 50)
  assert.equal(report.conflicts.length, 54)
  assert.equal(report.conflicts[0].relation, 'duplicate')
  assert.equal(report.conflicts[1].relation, 'uncertain')
  assert.equal(report.annotations[0].start_line, 1)
  assert.equal(report.annotations[0].path, 'docs/now')
})
test('only static imports and directives drop out of cross-file duplicate signatures', () => {
  function pair(a, b = a, ext = 'tsx', same = false) {
    return localReview({ files: [file('a.' + ext, a)] }, [
      { pr: { number: 2 }, files: [file((same ? 'a.' : 'b.') + ext, b)] },
    ])
  }
  for (const line of [
    "import React from 'react'",
    'import {x} from "pkg";',
    "import './base.css'",
    "'use client'",
    '  "use strict";',
    "'use server'",
  ]) {
    assert.equal(pair(line).status, 'Needs review')
    assert.equal(pair(line, line, 'tsx', true).conflicts[0].relation, 'uncertain')
  }
  assert.equal(pair('from shop import cart', undefined, 'py').status, 'Needs review')
  assert.equal(pair("import {\n+  Button,\n+  Input,\n+} from 'ui'").status, 'Needs review')
  assert.equal(pair('from shop import (\n+ cart,\n+ tax,\n+)', undefined, 'py').status, 'Needs review')
  for (const line of [
    "import('pkg')",
    "import x from 'pkg'; charge()",
    "'use client'; charge()",
    'return price * 0.9',
  ])
    assert.equal(pair(line).conflicts[0].relation, 'duplicate')
  const mixed = pair("'use client'\n+import {x} from 'a'\n+charge()", 'charge()')
  assert.equal(mixed.conflicts[0].relation, 'duplicate')
  assert.equal(mixed.annotations[0].start_line, 3)
})

test('discount variants prompt combined testing in either direction without asserting equivalence', () => {
  for (const ext of ['js', 'py']) {
    const pr = (number, line) => ({ pr: { number }, files: [file(number + '.' + ext, line)] })
    const a = pr(1, 'return price * 0.9')
    const inline =
      ext === 'py' ? 'def fee(total): return total * 0.9' : 'function fee(total) { return total * 0.9; }'
    assert.equal(localReview(a, [pr(2, inline)]).warnings.length, 1)
    if (ext === 'js')
      assert.equal(localReview(a, [pr(2, 'const fee = total => total * 0.9')]).warnings.length, 1)
    for (const line of [
      'return total * 0.9',
      'return total - total * 0.1',
      'total *= .90;',
      'return applyDiscount(total)',
    ]) {
      const b = pr(2, line)
      for (const result of [localReview(a, [b]), localReview(b, [a])]) {
        assert.equal(result.status, 'Needs review')
        assert.match(result.warnings[0], /combined test/)
        if (line.includes('Discount')) assert.match(result.warnings[0], /Possible/)
      }
    }
    for (const line of [
      'return total * 0.8',
      'return total - tax * 0.1',
      'return total - total * 0.2',
      'return convert(total)',
    ])
      assert.deepEqual(localReview(a, [pr(2, line)]).warnings, [])
    assert.equal(localReview(a, [pr(2, 'return price * 0.9')]).status, 'Overlap')
  }
})

test('a model is optional and must be completely configured over HTTPS', () => {
  validateProvider({})
  assert.equal(provider({}), null)
  assert.throws(() => validateProvider({ MODEL_URL: 'https://example.org' }))
  const env = { MODEL_NAME: 'review', MODEL_KEY: 'secret', MODEL_URL: 'https://example.org/chat' }
  validateProvider(env)
  assert.throws(() => validateProvider({ ...env, MODEL_URL: 'http://example.org/chat' }))
  assert.equal(JSON.stringify(provider(env)).includes('secret'), false)
})
test('GitHub repository permissions restrict team review to writers and administrators', () => {
  assert.equal(repositoryRole({ permissions: { pull: true } }, 3), null)
  assert.equal(repositoryRole({ permissions: { push: true } }, 3), 'reviewer')
  assert.equal(repositoryRole({ permissions: { admin: true } }, 3), 'admin')
  assert.equal(repositoryRole({ archived: true, permissions: { admin: true } }, 3), null)
})
test('two-agent live API, repository isolation, explicit AI consent and scoped human decisions', async (t) => {
  Object.assign(process.env, {
    ORIGIN: 'https://relay.test',
    MODEL_NAME: 'review',
    MODEL_URL: 'https://example.org/chat',
    MODEL_KEY: 'private',
    MAX_CONTEXT_BYTES: '1200',
  })
  const db = await connect()
  const server = application(db, false).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await db.close()
  })
  const id = '5',
    repo = { id, installation: '66', name: 'demo/code', branch: 'main' }
  await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
    hash('sid'),
    JSON.stringify({ login: 'sam', userId: '2', repos: [repo] }),
  ])
  const api = async (path, body, status = 200, sid = 'sid') => {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      headers: { cookie: 'sid=' + sid, origin: process.env.ORIGIN, 'content-type': 'application/json' },
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    })
    const result = await r.json()
    assert.equal(r.status, status, JSON.stringify(result))
    return result
  }
  const info = await api('me')
  const adapter = await fetch('http://127.0.0.1:' + server.address().port + '/api/adapter', {
    headers: { cookie: 'sid=sid' },
  })
  assert.match(adapter.headers.get('content-disposition'), /relay.js/)
  assert.match(await adapter.text(), /RELAY_TOKEN/)
  assert.equal(info.provider.origin, 'https://example.org')
  assert.ok(!JSON.stringify(info).includes('private'))
  await api('repos/6/connect', { verifier: 'core' }, 403)
  await api('repos/5/connect', { verifier: 'model' }, 409)
  assert.equal(await db.one("select * from repos where id='5'"), undefined)
  await api('repos/5/connect', { verifier: 'core' })
  await api('repos/5/connect', { verifier: 'model', providerId: info.provider.id }, 409)
  const prs = [],
    issues = [],
    files = [],
    checks = []
  for (let n = 1; n <= 2; n++) {
    const a = await addAgent(db, id, { name: 'Worker ' + n })
    if (n === 1) {
      assert.equal((await api('repos/5')).agents[0].last_contact, null)
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/v1/status', {
        headers: { authorization: 'Bearer ' + a.key },
      })
      assert.equal(res.status, 200)
      assert.ok((await api('repos/5')).agents[0].last_contact)
    }
    const path = 'src/' + n + '.js'
    const { lease } = await db.tx((tx) => reserve(tx, id, { issue: n, paths: [path] }, a.id))
    prs.push({
      user: { id: n },
      number: n,
      body: 'Fixes #' + n,
      title: 'PR ' + n,
      changed_files: 1,
      state: 'open',
      draft: false,
      mergeable: true,
      head: { repo: { id: 5 }, sha: String(n).repeat(40), ref: lease.branch },
      base: { repo: { id: 5 }, sha: 'base', ref: 'main' },
    })
    issues.push({ number: n, state: 'open', title: 'Requirement ' + n, body: 'First version' })
    files.push(file(path, 'x'.repeat(700)))
  }
  const client = async () => async (path, method, data) => {
    if (path.startsWith('/pulls?')) return prs
    const i = Number(path.split('/')[2]) - 1
    if (path.startsWith('/issues/')) return issues[i]
    if (path.startsWith('/pulls/')) return path.includes('/files?') ? [files[i]] : prs[i]
    if (path.startsWith('/compare/')) return { files: [files[0]] }
    if (path === '/check-runs') return { id: checks.push(data) }
    if (method === 'PATCH') return Object.assign(checks[i], data)
    throw Error(path)
  }
  let calls = 0
  const model = async (input) => {
    calls++
    return {
      spec: 'pass',
      reason: 'Meets requirements',
      peers: input.peers.map((p) => ({
        number: p.number,
        relation: 'independent',
        evidence: 'Separate features',
      })),
    }
  }
  async function run(group = false, ref = 'main') {
    await enqueue(
      db,
      id,
      group ? 'merge' : 'sync',
      group ? { base_sha: 'base', head_sha: 'group', base_ref: 'refs/heads/' + ref } : {},
    )
    await db.all('update jobs set due=now()')
    await runOne(db, client, model)
    assert.equal(await db.one('select error from jobs'), undefined)
    return db.all('select * from pulls order by num')
  }
  let [p, peer] = await run()
  assert.equal(p.status, 'Overlap')
  assert.equal(checks[0].output.annotations[0].path, 'src/1.js')
  assert.equal(checks[1].conclusion, 'failure')
  const confirm = 'repos/5/reviews/1/confirm',
    note = 'Checked the issue and test results'
  await api(confirm, { digest: p.detail.digest, note }, 409)
  assert.equal(p.detail.overridable, true)
  const override = {
    digest: p.detail.digest,
    note: 'Separate runtime targets, both test suites pass together.',
    override: true,
  }
  await api('repos/5/reviews/2/confirm', { ...override, digest: peer.detail.digest }, 403)
  await api(confirm, { ...override, note: '  yes  ' }, 400)
  await api(confirm, override)
  await api(confirm, override, 409)
  ;[p, peer] = await run()
  assert.equal(p.status, 'Verified')
  assert.equal(p.detail.decision.note, override.note)
  assert.equal(p.detail.overridden, true)
  assert.equal(peer.status, 'Overlap')
  assert.equal(peer.detail.overridable, true)
  assert.equal(checks.at(-1).conclusion, 'success')
  assert.ok(!checks.at(-1).output.summary.includes(override.note))
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'success')
  prs[1].head.sha = 'updated-peer'
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'failure')
  ;[p] = await run()
  assert.equal(p.status, 'Overlap')
  assert.equal(p.detail.decision, undefined)
  await api(confirm, override, 409)
  files[1] = file('src/2.js', "import React from 'react'")
  files[0] = file('src/1.js', "import React from 'react'")
  prs[0].head.sha = 'import-one'
  prs[1].head.sha = 'import-two'
  const imports = await run()
  assert.deepEqual(
    imports.map((r) => r.status),
    ['Needs review', 'Needs review'],
  )
  files[0] = file('src/1.js', 'x'.repeat(700))
  prs[0].head.sha = 'restored'
  files[1] = file('src/2.js', 'y'.repeat(700))
  prs[1].head.sha = 'revised'
  ;[p] = await run()
  assert.equal(p.status, 'Needs review')
  assert.equal(p.detail.signable, true)
  const count = checks.length
  await run()
  assert.equal(checks.length, count)
  const data = { digest: p.detail.digest, note }
  await api(confirm, { ...data, override: true }, 409)
  await api('repos/6/reviews/1/confirm', data, 403)
  await api(confirm, { digest: '0'.repeat(64), note }, 409)
  await api(confirm, { ...data, note: 'yes' }, 400)
  await api(confirm, data)
  await api(confirm, data, 409)
  ;[p] = await run()
  assert.equal(checks.length, count + 1)
  assert.equal(p.status, 'Verified')
  assert.equal(p.detail.decision.actor, 'sam')
  assert.equal(p.detail.decision.note, note)
  await run(true, 'unrelated')
  assert.equal(checks.at(-1).conclusion, 'failure')
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'success')
  issues[0].body = 'New requirement'
  await run(true)
  assert.equal(checks.at(-1).conclusion, 'failure')
  ;[p] = await run()
  assert.equal(p.status, 'Needs review')
  assert.equal(await db.one('select 1 from attestations'), undefined)
  await api(confirm, { ...data, digest: p.detail.digest })
  prs[1].head.sha = 'changed-again'
  ;[p] = await run()
  assert.equal(p.status, 'Needs review')
  files[1].patch = undefined
  ;[p] = await run()
  assert.equal(p.detail.signable, false)
  await api(confirm, { digest: p.detail.digest, note }, 409)
  assert.equal(calls, 0)
  assert.equal(await db.one('select * from usage_daily'), undefined)
  files[0] = file('src/1.js', 'first')
  files[1] = file('src/2.js', 'second')
  await api('repos/5/verifier', { verifier: 'model', providerId: info.provider.id })
  ;[p] = await run()
  assert.equal(p.status, 'Verified')
  assert.equal(calls, 2)
  process.env.MODEL_URL = 'https://other.example.org/chat'
  ;[p] = await run()
  assert.equal(p.status, 'Needs review')
  assert.equal(calls, 2)
  await api('repos/5/verifier', { verifier: 'model', providerId: info.provider.id }, 409)
  await api('repos/5/verifier', { verifier: 'core' })
  ;[p] = await run()
  assert.equal(p.detail.engine, 'core')
  assert.equal(p.status, 'Needs review')
  assert.equal(calls, 2)
  await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
    hash('writer'),
    JSON.stringify({ login: 'kim', userId: '2', repos: [{ ...repo, role: 'reviewer' }] }),
  ])
  const writer = (path, body, status = 200) => api(path, body, status, 'writer')
  assert.deepEqual((await writer('me')).repos, [])
  await writer('repos/5', undefined, 403)
  await api('repos/5/team', { enabled: true })
  assert.deepEqual((await writer('me')).repos, [])
  await writer('repos/5', undefined, 403)
  await db.all('update sessions set login_started=clock_timestamp() where id=$1', [hash('writer')])
  const [one, two] = await run()
  const inbox = await writer('repos/5')
  assert.equal(inbox.reviewOnly, true)
  assert.equal(inbox.agents, undefined)
  assert.equal(inbox.leases, undefined)
  for (const op of ['connect', 'team', 'verifier', 'agents', 'leases', 'sync', 'settings'])
    await writer('repos/5/' + op, {}, 403)
  await writer('repos/5/reviews/2/confirm', { digest: two.detail.digest, note }, 403)
  await writer(confirm, { digest: one.detail.digest, note })
  assert.equal((await run())[0].detail.decision.actor, 'kim')
  await api('repos/5/team', { enabled: false })
  await writer('repos/5', undefined, 403)
  assert.equal((await run())[0].status, 'Needs review')
})
