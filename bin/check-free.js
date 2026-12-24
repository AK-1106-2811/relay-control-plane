import { pathToFileURL } from 'node:url'
import { validateSettings } from '../server/config.js'
import { appIdentity, github } from '../server/github.js'

// Read-only operator check. Never print the JWT, app response, URL or secrets.
export function configurationProblems(env, app, hook) {
  const problems = []
  if (
    String(app?.id) !== env.GH_APP_ID ||
    app?.slug !== env.GH_APP_SLUG ||
    (app?.client_id && app.client_id !== env.GH_CLIENT_ID)
  )
    problems.push('Verify GitHub App ID, client ID and slug.')
  const expected = {
    metadata: 'read',
    contents: 'read',
    issues: 'read',
    pull_requests: 'read',
    checks: 'write',
  }
  for (const [name, level] of Object.entries(expected)) {
    if (app?.permissions?.[name] !== level)
      problems.push('Set ' + name + ' permission to ' + level + '.')
  }
  if (
    Object.keys(app?.permissions ?? {}).some(
      (name) => !Object.hasOwn(expected, name) && app.permissions[name] !== 'none',
    )
  )
    problems.push('Remove permissions outside the free app profile.')
  for (const event of ['pull_request', 'issues', 'check_run', 'push']) {
    if (!Array.isArray(app?.events) || !app.events.includes(event))
      problems.push('Subscribe to ' + event + '.')
  }
  if (hook?.url !== env.ORIGIN + '/webhooks/github') problems.push('Check the webhook origin and path.')
  if (hook?.content_type !== 'json' || String(hook?.insecure_ssl) !== '0' || !hook?.secret)
    problems.push('Use JSON, enable certificate verification and configure a webhook secret.')
  return problems
}
async function main() {
  const env = process.env
  if (env.RELAY_PUBLIC_FREE !== 'true') throw Error('Wrong profile')
  validateSettings(env)
  const token = await appIdentity()
  const app = await github(token, '/app')
  const hook = await github(token, '/app/hook/config')
  const problems = configurationProblems(env, app, hook)
  if (problems.length) {
    for (const p of problems) console.error(p)
    process.exitCode = 1
  } else {
    console.log('App identity, permissions, required subscriptions and webhook settings passed.')
    console.log(
      'Still verify public availability, OAuth client, callback and setup URLs, signed deliveries and real user access.',
    )
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error(
      'Cannot verify the public free GitHub App. Check the service profile, credentials and GitHub connectivity.',
    )
    process.exitCode = 1
  })
}
