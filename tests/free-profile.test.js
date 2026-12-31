import { test } from 'node:test'
import assert from 'node:assert/strict'
import { configurationProblems } from '../bin/check-free.js'

test('free GitHub App operator check detects missing events, excessive permissions and a mismatched service without echoing secrets', () => {
  const env = {
    ORIGIN: 'https://example.org',
    GH_APP_ID: '5',
    GH_APP_SLUG: 'test',
    GH_CLIENT_ID: 'fake',
  }
  const app = {
    id: 5,
    slug: 'test',
    client_id: 'fake',
    permissions: {
      metadata: 'read',
      issues: 'read',
      contents: 'read',
      pull_requests: 'read',
      checks: 'write',
    },
    events: ['pull_request', 'push', 'issues', 'check_run'],
  }
  const hook = {
    url: env.ORIGIN + '/webhooks/github',
    secret: 'redacted',
    content_type: 'json',
    insecure_ssl: '0',
  }
  assert.deepEqual(configurationProblems(env, app, hook), [])
  for (const config of [
    { id: 99 },
    { slug: 'other' },
    { client_id: 'wrong' },
    { events: ['push'] },
    { permissions: { ...app.permissions, contents: 'write' } },
    { permissions: { ...app.permissions, administration: 'write' } },
  ])
    assert.ok(configurationProblems(env, { ...app, ...config }, hook).length)
  for (const change of [
    { url: 'https://example.org/wrong?token=redacted' },
    { insecure_ssl: 1 },
    { content_type: 'form' },
    { secret: null },
  ]) {
    const issues = configurationProblems(env, app, { ...hook, ...change })
    assert.ok(issues.length)
    assert.ok(!JSON.stringify(issues).includes('redacted'))
  }
})
