import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { connect, hash } from '../server/db.js'
import { application } from '../server/app.js'

const dir = 'test-results/free'
await mkdir(dir, { recursive: true })
const db = await connect()
Object.assign(process.env, {
  MODE: 'live',
  RELAY_PUBLIC_FREE: 'true',
  GH_APP_SLUG: 'relay-example',
  ORIGIN: 'http://127.0.0.1',
})
const client = async (repo) => async (path) =>
  path === ''
    ? { id: Number(repo.id), full_name: repo.name, default_branch: 'main', has_issues: true }
    : { user: { id: 1 }, permission: 'admin' }
const server = createServer().listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
process.env.ORIGIN = origin
server.on('request', application(db, false, undefined, null, client))
let browser
try {
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    if (
      !route
        .request()
        .url()
        .startsWith(origin + '/')
    )
      return route.abort()
    return route.continue()
  })
  const see = async (text) => page.getByText(text, { exact: true }).first().waitFor()
  const shot = async (name) => {
    if (name !== 'overview') {
      await see('Use a private test repository only for now.')
      await page.getByText(/For help or data removal/).waitFor()
      await page.getByText(/Connected agents must follow stop signals/).waitFor()
    }
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 860 })
      await page.evaluate(() => document.fonts.ready)
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' overflows at ' + width,
      )
      if (width !== 768)
        await page.screenshot({ path: dir + '/' + name + '-' + width + '.png', fullPage: true })
    }
  }
  await page.goto(origin)
  await see('Coordinate your coding agents')
  await shot('welcome')
  assert.equal((await page.request.get(origin + '/api/compare')).status(), 401)
  const profile = { login: 'sam', userId: '1', repos: [], installationState: 'missing' }
  const sign = async () => {
    await db.all(
      "insert into sessions values($1,$2,now()+interval '15 minutes',clock_timestamp()) on conflict(id) do update set profile=excluded.profile",
      [hash('sample'), JSON.stringify(profile)],
    )
    await page.context().addCookies([{ name: 'sid', value: 'sample', url: origin }])
    await page.goto(origin + '/?setup=github')
  }
  await sign()
  await see('Connect GitHub to Relay')
  assert.equal(
    await page.getByRole('link', { name: /Install the GitHub App/ }).getAttribute('href'),
    'https://github.com/apps/relay-example/installations/new',
  )
  await page.locator('summary').click()
  await shot('install')
  profile.installationState = 'present'
  profile.repos = Array.from({ length: 8 }, (_, i) => ({
    id: String(i + 7),
    role: 'admin',
    name: 'sample-team/' + (i === 0 ? 'shopping-cart' : 'example-' + i),
    installation: '123',
    branch: 'main',
  }))
  await sign()
  await see('Choose a repository')
  const search = page.getByRole('searchbox')
  await search.fill('missing')
  await see('0 of 8 available')
  await search.fill('CART')
  await page.getByRole('combobox', { name: /GitHub repository/ }).selectOption('7')
  await shot('choose')
  assert.equal(await page.getByText('AI-assisted review').count(), 0)
  await page.getByRole('button', { name: 'Connect repository' }).click()
  await page.getByRole('heading', { name: 'Overview' }).waitFor()
  assert.deepEqual(await db.all('select id,verifier from repos'), [{ id: '7', verifier: 'core' }])
  const shortcuts = page.getByRole('region', { name: 'Try these' })
  await shortcuts.waitFor()
  await shot('overview')
  for (const [action, heading] of [
    [/Connect an agent/, 'Agents'],
    [/Divide the work/, 'File leases'],
    [/Review changes/, 'Pull requests'],
    [/Pause new work/, 'Settings'],
  ]) {
    await shortcuts.getByRole('button', { name: action }).click()
    await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor()
    if (heading !== 'Settings') await page.getByRole('button', { name: 'Overview', exact: true }).click()
  }
  await see('Free local checks')
  assert.equal(await page.getByText('AI usage and limits').count(), 0)
  await page.goto(origin + '/?setup=github')
  await see('Open existing workspace')
  assert.equal(await page.locator('option[value="7"]').count(), 0)
  await page.getByRole('link', { name: 'Open existing workspace' }).click()
  await page.getByRole('heading', { name: 'Overview' }).waitFor()
  await page.getByRole('button', { name: 'Quick start', exact: true }).click()
  const tool = page.getByRole('link', { name: 'Download relay-compare.mjs' })
  assert.equal(await tool.getAttribute('href'), '/api/compare')
  const response = await page.request.get(origin + '/api/compare')
  assert.equal(response.status(), 200)
  assert.match(response.headers()['content-disposition'], /attachment.*relay-compare.mjs/)
  assert.deepEqual(await response.body(), await readFile('bin/compare.js'))
  assert.deepEqual(errors, [])
  console.log(
    'Free sign-in screen, installation help, repository search, local reviews, settings and return to existing workspace passed at loopback. Simulated GitHub and real Relay API.',
  )
} finally {
  await browser?.close()
  server.close()
  await db.close()
}
