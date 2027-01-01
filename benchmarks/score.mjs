// Audit the local transcripts, rejecting incomplete runs and incomparable test results.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const [plans, ...dirs] = process.argv.slice(2)
const read = (dir, name) => JSON.parse(readFileSync(join(dir, name), 'utf8'))
const rows = read(plans, 'plans.json').map(({ score: s }) => ({
  id: s.id,
  risk: s.risk,
  relay: s.relay.includes('stop'),
  coord: s.coord.length > 0,
  foremerge: s.foremerge.length > 0,
}))
const pairs = []
for (const dir of dirs)
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const { name, fail, controls, tree, review, relay, staticCheck, executed } = read(dir, file)
    assert.deepEqual(
      controls.map((c) => c.status),
      [0, 0, 0, Number(fail)],
    )
    assert(controls.every((c) => c.err.includes('Ran 1 test')))
    assert.deepEqual(
      relay.cases.map((c) => c.test),
      ['pass', 'pass', 'pass'],
    )
    assert.equal(relay.pairs.length, 1)
    for (const { out, status } of [staticCheck, executed]) {
      assert.equal(out.base, relay.cases[0].sha)
      assert.deepEqual(
        out.inputs,
        relay.cases.slice(1).map((c) => c.sha),
      )
      assert.equal(out.candidate_tree, tree)
      assert([0, 1].includes(status))
      assert.equal(out.gate.verdict, status ? 'fail' : 'pass')
    }
    const observation = executed.out.execution.observation
    assert.equal(observation.harness, 'unittest')
    assert.equal(observation.tests_run, 1)
    assert.equal(observation.tests_skipped, 0)
    assert(['failed', 'passed'].includes(observation.status))
    const outcome = relay.pairs[0].outcome
    assert(['pass', 'failed together twice'].includes(outcome))
    pairs.push({
      id: name,
      risk: fail || name === 'helper',
      relay: review.some((r) => r.status === 'Overlap'),
      radar: staticCheck.status === 1,
      fail,
      relayTest: outcome !== 'pass',
      radarTest: observation.status === 'failed',
    })
  }
function totals(data, field, tools) {
  for (const tool of tools) {
    const counts = [true, false].map((expected) => {
      const subset = data.filter((r) => r[field] === expected)
      return subset.filter((r) => r[tool]).length + '/' + subset.length
    })
    console.log(tool, 'flagged', counts[0], 'positives and', counts[1], 'controls')
  }
}
assert.deepEqual(
  new Set(rows.map((r) => r.id)),
  new Set([
    'same-file',
    'identical',
    'similar',
    'rewards',
    'receipt',
    'two-adds',
    'remove-change',
    'different',
    'lookalike',
    'distinct',
  ]),
)
assert.equal(rows.length, 10)
assert.deepEqual(
  new Set(pairs.map((r) => r.id)),
  new Set(['discount', 'signature', 'budget', 'migration', 'helper', 'safe', 'lookalike']),
)
assert.equal(pairs.length, 7)
console.table(rows)
totals(rows, 'risk', ['relay', 'coord', 'foremerge'])
console.table(pairs)
totals(pairs, 'risk', ['relay', 'radar'])
totals(pairs, 'fail', ['relayTest', 'radarTest'])
