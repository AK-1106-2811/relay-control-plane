import test from 'node:test'
import assert from 'node:assert/strict'
import { seal, unseal, manifest, restrictedClient } from '../server/managed.js'
import { lessonReview } from '../server/lesson.js'
import { lessonTransport } from '../server/status.js'

test('private registration is encrypted and cannot be modified', () => {
  const cfg = { GH_PRIVATE_KEY: 'example', GH_WEBHOOK_SECRET: 'test' }
  const key = 'af'.repeat(32)
  const encrypted = seal(cfg, key)
  assert.deepEqual(unseal(encrypted, key), cfg)
  assert.throws(() => unseal(encrypted, 'aa'.repeat(32)))
  assert.notEqual(seal(cfg, key), encrypted)
  const setup = manifest('https://example.com', '123')
  assert.equal(setup.public, false)
  assert.equal(setup.default_permissions.contents, 'read')
  assert.equal(setup.default_permissions.checks, 'write')
})
test('curriculum compares distinct commands and rejects unrelated edits', () => {
  const target = {
    number: 1,
    files: [
      {
        filename: 'relay-lab/branch.mjs',
        patch: '+export function currentBranch() {\n+return "git branch --show-current";\n+}',
      },
    ],
  }
  const issue = {
    body: 'In relay-lab/branch.mjs export a function named currentBranch returning git branch --show-current.',
  }
  const result = lessonReview({
    target,
    issue,
    peers: [{ number: 2, files: [{ filename: 'other.mjs', patch: '+git symbolic-ref --short HEAD' }] }],
  })
  assert.equal(result.spec, 'pass')
  assert.equal(result.peers[0].relation, 'duplicate')
  target.files[0].patch += '\n+anything()'
  assert.equal(lessonReview({ target, issue, peers: [] }).spec, 'uncertain')
})
test('practice can only inspect the assigned base and cannot write code', async () => {
  const call = async (path) => (path.startsWith('/pulls?') ? path : { base: { ref: 'main' } })
  for (const transport of [lessonTransport, restrictedClient]) {
    const client = transport(call, 'relay-lab/lesson')
    assert.match(await client('/pulls?page=1'), /base=relay-lab%2Flesson/)
    await assert.rejects(client('/pulls/2'))
  }
  await assert.rejects(lessonTransport(call, 'relay-lab/lesson')('/contents/test', 'PUT'))
})
