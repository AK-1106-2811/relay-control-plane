// Scripted callers, fresh local state, no model or GitHub sessions.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { connect } from '../server/db.js'
import { addAgent, reserve } from '../server/leases.js'
import { issuePlan } from '../server/intents.js'
import { checkWork } from '../server/conflicts.js'

const [coord, exe] = process.argv.slice(2)
assert(coord && exe, 'Supply Agent Coord source folder and Foremerge executable')
mkdirSync('tmp', { recursive: true })
const out = mkdtempSync(resolve('tmp/plans-'))
console.log(out)
process.env.AGENT_COORD_HOME = join(out, 'coord')
delete process.env.FOREMERGE_DB
const mod = (name) => import(pathToFileURL(resolve(coord, 'lib', name + '.mjs')))
const { getDb } = await mod('store')
const { ensureAgent, setIntent, markDead } = await mod('agents')
const { claimFile, claimResource } = await mod('leases')
const { workspaceId } = await mod('path-canon')
const { findOverlappingPeers, taskSimilarity } = await mod('overlap')
const db = getDb()
const relay = await connect()
const results = []
const plans = [
  ['same-file', true, 'Revise error response format', 'Add request logging', null, null, true],
  ['identical', true, 'Send welcome email after registration', 'Send welcome email after registration'],
  [
    'similar',
    true,
    'Add invoice download button to billing page',
    'Implement invoice download button on billing page',
  ],
  ['rewards', true, 'Implement a loyalty rewards system', 'Allow customers to earn points on purchases'],
  [
    'receipt',
    true,
    'Email a receipt when checkout completes',
    'Send proof of purchase to the buyer after payment',
  ],
  ['two-adds', true, 'Credit points for purchases', 'Implement loyalty accrual', 'add', 'add'],
  [
    'remove-change',
    true,
    'Delete legacy price calculator',
    'Support tax inclusive totals',
    'remove',
    'change',
  ],
  ['different', false, 'Refresh the settings sidebar', 'Log payment errors'],
  [
    'lookalike',
    false,
    'Translate checkout confirmation email into French',
    'Translate checkout confirmation email into German',
  ],
  ['distinct', false, 'Create coupon validator', 'Build shipping estimator', 'add', 'add'],
]
try {
  for (const [i, [id, risk, a, b, opA, opB, same]] of plans.entries()) {
    const cwd = join(out, id)
    mkdirSync(cwd)
    const run = (cmd, ...args) =>
      execFileSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true, timeout: 30000 })
    run('git', 'init', '-q', '-b', 'main')
    run(
      'git',
      '-c',
      'user.email=trial@example.invalid',
      '-c',
      'user.name=Trial',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'base',
      '--allow-empty',
    )
    const fm = (...args) => JSON.parse(run(resolve(exe), '--json', ...args)).data
    fm('init')
    const repo = String(100 + i)
    await relay.all('insert into repos(id,name) values($1,$2)', [repo, id])
    const ws = workspaceId(cwd)
    const people = []
    const pair = []
    for (const j of [0, 1]) {
      const task = j ? b : a
      const path = j && !same ? 'right.py' : 'left.py'
      const op = j ? opB : opA
      const key =
        id === 'distinct'
          ? j
            ? 'shipping'
            : 'coupon'
          : id === 'two-adds'
            ? 'loyalty'
            : 'calculatePrice'
      const agentId = (j ? 'gold' : 'blue') + i
      ensureAgent(db, { agentId, repoPath: cwd, task })
      setIntent(db, agentId, task)
      const peers = findOverlappingPeers(db, { agentId, workspaceId: ws, task })
      const file = claimFile(db, { agentId, workspaceId: ws, path })
      const resource = op ? claimResource(db, { agentId, resourceId: 'symbol:' + key }) : null
      const agent = (await addAgent(relay, repo, { name: agentId })).id
      const claims = op ? [{ kind: 'symbol', key, op }] : issuePlan(task)
      const r = await relay.tx((tx) =>
        reserve(
          tx,
          repo,
          { issue: j + 1, paths: [path], claims, requestKey: 'trial-' + agentId },
          agent,
        ),
      )
      const fid = fm('agent', 'register', '--name', agentId, '--no-worktree').id
      const f = fm(
        'intent',
        'publish',
        '--agent',
        fid,
        '--task',
        'task-' + j,
        '--summary',
        task,
        '--scope',
        'file:' + path + '=modify',
        ...(op ? ['--scope', 'symbol:' + key + '=' + (op === 'change' ? 'modify' : op)] : []),
      )
      people.push({ agent, agentId, lease: r.lease })
      pair.push({
        task,
        path,
        claims,
        relay: r.action,
        reason: r.reason,
        peers,
        file,
        resource,
        foremerge: f.conflicts,
        related: f.related_work,
      })
    }
    for (const [j, { agent, agentId, lease }] of people.entries()) {
      markDead(db, agentId)
      if (!lease) {
        pair[j].allowed = false
        continue
      }
      try {
        pair[j].allowed = (
          await checkWork(relay, agent, lease.id, { branch: lease.branch, paths: lease.paths })
        ).allowed
      } catch (e) {
        if (e.extra?.allowed !== false) throw e
        pair[j].allowed = false
      }
    }
    const g = pair[1]
    assert(Array.isArray(g.foremerge))
    assert(pair[0].file.granted && pair[0].resource?.granted !== false)
    assert.equal(pair[0].foremerge.length, 0)
    assert.equal(pair[0].peers.length, 0)
    const score = {
      id,
      risk,
      relay: pair.map((p) => (p.allowed ? 'go' : 'stop')).join('/'),
      similarity: taskSimilarity(a, b),
      coord: [
        g.peers.length ? 'text' : '',
        !g.file.granted ? 'file' : '',
        g.resource?.granted === false ? 'resource' : '',
      ].filter(Boolean),
      foremerge: g.foremerge.map((x) => x.severity),
    }
    results.push({ score, pair })
    console.log(JSON.stringify(score))
    writeFileSync(join(out, 'plans.json'), JSON.stringify(results, null, 2))
  }
} finally {
  await relay.close()
  db.close()
}
console.log('Finished', results.length, 'plan pairs')
