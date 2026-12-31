import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { connect, hash } from '../server/db.js'
import { application } from '../server/app.js'

const dir = 'test-results/free'
await mkdir(dir, { recursive: true })
const db = await connect()
Object.assign(process.env, {
  MODE: 'live',
  RELAY_HOSTED_MCP: 'true',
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
  const context = await browser.newContext()
  const page = await context.newPage()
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
      if (name === 'welcome') {
        const notice = await page.locator('#github-sign-in-notice').boundingBox()
        const link = await signIn.boundingBox()
        assert.ok(
          notice && link && notice.y + notice.height <= link.y,
          'Notice precedes sign-in at ' + width,
        )
      }
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' overflows at ' + width,
      )
      if (width !== 768)
        await page.screenshot({ path: dir + '/' + name + '-' + width + '.png', fullPage: true })
    }
  }
  let coldStarts = 0
  const recovered = Promise.withResolvers()
  await page.route(origin + '/api/me', async (route) => {
    coldStarts++
    if (coldStarts === 1) return route.fulfill({ status: 503, body: 'Service starting' })
    await recovered.promise
    return route.fallback()
  })
  await page.goto(origin)
  await see('Waiting for RELAY to respond. Retrying…')
  recovered.resolve()
  await see('Coordinate your coding agents')
  assert.equal(coldStarts, 2)
  const signIn = page.getByRole('link', { name: 'Sign in on github.com', exact: true })
  await see(
    'Relay is independent of GitHub. You’ll sign in on github.com and return to Relay. Relay never asks for your GitHub password or verification code.',
  )
  assert.equal(await signIn.getAttribute('aria-describedby'), 'github-sign-in-notice')
  assert.equal(await page.locator('input,form,iframe').count(), 0)
  const signInPath = await signIn.getAttribute('href')
  assert.equal(signInPath, '/auth/github')
  const loginResponse = await page.request.get(origin + signInPath, { maxRedirects: 0 })
  assert.equal(loginResponse.status(), 302)
  const destination = new URL(loginResponse.headers().location)
  assert.equal(destination.origin + destination.pathname, 'https://github.com/login/oauth/authorize')
  assert.equal(destination.searchParams.get('redirect_uri'), origin + '/auth/callback')
  for (const path of ['/login-lab.html', '/login-lab.js']) {
    assert.equal((await page.request.get(origin + path, { maxRedirects: 0 })).status(), 410)
  }
  for (const path of ['/api/adapter', '/api/compare']) {
    assert.equal((await page.request.get(origin + path, { maxRedirects: 0 })).status(), 401)
  }
  await shot('welcome')
  const demoLink = page.getByRole('link', { name: /Try Relay/ })
  assert.equal(await demoLink.getAttribute('href'), '/demo')
  const demoRequests = []
  const watchDemo = (request) => {
    const url = new URL(request.url())
    // Antivirus injects this script into local HTML on some Windows hosts.
    // The route above still blocks it along with all other external traffic.
    if (
      request.resourceType() === 'script' &&
      url.hostname === 'gc.kis.v2.scr.kaspersky-labs.com' &&
      /^\/[a-f0-9-]{36}\/main\.js$/i.test(url.pathname)
    )
      return
    if (
      url.origin !== origin ||
      request.method() !== 'GET' ||
      !/^\/(demo\/?$|assets\/|icon\.svg$)/.test(url.pathname)
    )
      demoRequests.push([url.hostname, url.pathname])
  }
  page.on('request', watchDemo)
  await demoLink.click()
  await see('Two agents. One discount.')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const demoShot = async (name, width) => {
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
    await page.screenshot({ path: dir + '/demo-' + name + '-' + width + '.png', fullPage: true })
  }
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 820 })
    await page.emulateMedia({ reducedMotion: width === 768 ? 'reduce' : 'no-preference' })
    await page.reload()
    await see('Simulated agents · No GitHub access')
    await see('Two agents. One discount.')
    const totals = page.locator('.receipt strong')
    assert.deepEqual(await totals.allTextContents(), ['$100', '$90', '$81'])
    await demoShot('discount', width)
    const firstFix = await page.getByRole('button', { name: 'Keep cart discount' }).boundingBox()
    assert.ok(firstFix && firstFix.y + firstFix.height <= 820, 'First fix visible at ' + width)
    await click('Keep cart discount')
    await see('Retest passed · $90 charged')
    assert.deepEqual(await totals.allTextContents(), ['$100', '$90', '$90'])
    await click('Try another fix')
    await click('Keep payment discount')
    assert.deepEqual(await totals.allTextContents(), ['$100', '$100', '$90'])
    await see('Retest passed · $90 charged')
    await demoShot('discount-fixed', width)
    await click('Try a file handoff')
    await see('Two agents, one file')
    await click('Reserve for Gold')
    await see('Reservation blocked')
    await demoShot('conflict', width)
    await click('Queue Gold')
    await see('Gold is waiting')
    await click('Release Blue’s file')
    await see('Gold took over automatically')
    await click('Try the other choice')
    await click('Split by function')
    await see('Both agents can work')
    await see('checkout.js → shipping()')
    await click('Explore the agent map')
    await see('One order would get two receipts')
    assert.equal(await page.locator('.map-agent').count(), 4)
    assert.ok(
      await page
        .locator('.map-canvas img')
        .evaluateAll((images) => images.every((image) => image.naturalWidth > 0)),
    )
    assert.ok(
      await page
        .locator('.map-check')
        .evaluateAll((buttons) =>
          buttons.every(
            (button) =>
              getComputedStyle(button.querySelector('path')).stroke === getComputedStyle(button).color,
          ),
        ),
    )
    assert.equal(await page.locator('.map-check.Verified').count(), 2)
    assert.equal(await page.locator('.map-track .pending').count(), 2)
    assert.equal(await page.locator('.map-track circle').first().isVisible(), width !== 768)
    await demoShot('map-blocked', width)
    await click('Claude Code')
    await see('Claude Code · #248 · Verified')
    await click('#245 feat/order-email')
    await see('Gemini · #245 · Verifying')
    await click('Cursor · Verified')
    await see('Cursor · #246 · Verified')
    await click('Review Codex overlap')
    await see('Codex · #247 · Blocked')
    await click('Expand map')
    await demoShot('map-expanded', width)
    await click('Shrink map')
    await click('main')
    await see('2 of 4 checks passed')
    await click('Keep the payment receipt')
    await see('Rechecking Codex and Gemini')
    assert.equal(await page.locator('.map-check.Verifying').count(), 2)
    await see('All four changes verified')
    assert.equal(await page.locator('.map-check.Verified').count(), 4)
    assert.equal(await page.locator('.map-track .pending').count(), 0)
    await page
      .locator('.map-canvas')
      .evaluate((map) => Promise.all(map.getAnimations({ subtree: true }).map((a) => a.finished)))
    await demoShot('map-verified', width)
    await click('Replay map')
    await see('One order would get two receipts')
    await click('Keep the payment receipt')
    await click('Restart')
    await see('$81')
    await click('Agent map')
    await see('One order would get two receipts')
    await click('Keep the payment receipt')
    await see('All four changes verified')
    await click('View benchmarks')
    await see('Measured results')
    await see('7.2% fewer tokens with Relay')
    await see('111.42 s')
    await see('92.06 s')
    await demoShot('benchmarks', width)
    await page.getByRole('checkbox').check()
    await see('Estimate · 4.5% more tokens with Relay')
    await click('First run')
    await see('34.12 s')
    await click('Replay demo')
    await see('$81')
    await click('File handoff')
    await see('Blue has the file')
    await page.goBack()
    await see('$81')
    await click('Agent map')
    await click('Restart')
    await see('$81')
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  assert.deepEqual(demoRequests, [])
  page.off('request', watchDemo)
  await page.getByRole('link', { name: 'Exit demo' }).click()
  await see('Coordinate your coding agents')
  assert.deepEqual(await db.all('select id from repos'), [])
  console.log(
    'Demo passed at 320, 390, 768 and 1280 px, including both fixes, handoffs, receipt checks, replay and benchmarks.',
  )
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
  const shortcuts = page.getByRole('region', { name: 'Try these first' })
  await shortcuts.waitFor()
  await see('0 of 2 checked in')
  await shot('overview')
  assert.equal(
    await page.getByRole('link', { name: 'Explore a sample agent map' }).getAttribute('href'),
    '/demo#map',
  )
  await click('Add first agent')
  await page.getByRole('dialog').getByText('Codex', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  const beforeDemo = await page.evaluate(() => localStorage.repo)
  for (const [action, label, path, heading] of [
    [null, 'Try the demo', '/demo', 'Two agents. One discount.'],
    [/Hand off a file/, 'Try a sample handoff', '/demo#handoff', 'Two agents, one file'],
    [/Spot duplicate fixes/, 'Try the receipt example', '/demo#map', 'Four agents, one repository'],
  ]) {
    if (action) {
      await shortcuts.getByRole('button', { name: action }).click()
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 820 })
        assert.ok(await shortcuts.evaluate((el) => el.scrollWidth <= el.clientWidth))
        await shortcuts.screenshot({ path: dir + '/guide-' + path.split('#')[1] + '-' + width + '.png' })
      }
    }
    const link = shortcuts.getByRole('link', { name: label })
    assert.equal(await link.getAttribute('href'), path)
    await link.click()
    await see(heading)
    page.on('request', watchDemo)
    assert.equal(await page.getByText('sample-team/shopping-cart').count(), 0)
    await click('Benchmarks')
    assert.deepEqual(demoRequests, [])
    page.off('request', watchDemo)
    await page.getByRole('link', { name: 'Get started with Relay' }).click()
    await shortcuts.waitFor()
    assert.equal(await page.evaluate(() => localStorage.repo), beforeDemo)
  }
  for (const [action, label, heading] of [
    [/Connect two agents/, 'View agents', 'Agents'],
    [/Hand off a file/, 'See file reservations', 'File leases'],
    [/Spot duplicate fixes/, 'View pull requests', 'Pull requests'],
  ]) {
    await shortcuts.getByRole('button', { name: action }).click()
    await shortcuts.getByRole('button', { name: label }).click()
    await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor()
    await click('Overview')
  }
  assert.equal(await page.getByRole('button', { name: 'Review findings' }).count(), 0)
  await click('Conflicts')
  await see('Plan conflicts')
  await page.getByText(/No conflicts between declared plans/).waitFor()
  await page.getByText('Run combined tests when local branches change').click()
  await see('bin/watch.js')
  await click('Settings')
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
  await click('Agents')
  await click('Add agent')
  const modal = page.getByRole('dialog')
  await modal.getByText('Codex', { exact: true }).waitFor()
  await modal.screenshot({ path: dir + '/mcp-picker.png' })
  for (const app of ['Cursor', 'Antigravity', 'Other MCP client']) {
    await modal.getByText(app, { exact: true }).click()
    await modal.getByText(origin + '/mcp', { exact: true }).waitFor()
    await modal.locator('summary').last().click()
    const json = await modal.locator('code').filter({ hasText: 'mcpServers' }).innerText()
    const [[name, config]] = Object.entries(JSON.parse(json).mcpServers)
    assert.match(name, /^relay-[a-f0-9]{8}$/)
    assert.deepEqual(
      config,
      app === 'Antigravity' ? { serverUrl: origin + '/mcp' } : { url: origin + '/mcp' },
    )
    if (app === 'Cursor') {
      const link = new URL(
        await modal.getByRole('link', { name: 'Open in Cursor' }).getAttribute('href'),
      )
      assert.equal(
        link.protocol + '//' + link.host + link.pathname,
        'cursor://anysphere.cursor-deeplink/mcp/install',
      )
      assert.equal(link.searchParams.get('name'), name)
      assert.deepEqual(
        JSON.parse(Buffer.from(link.searchParams.get('config'), 'base64').toString()),
        config,
      )
    }
    if (app === 'Antigravity') {
      await modal.getByText('Using the Antigravity CLI?').click()
      await modal
        .getByText('agy mcp add --type http ' + name + ' ' + origin + '/mcp', { exact: true })
        .waitFor()
    }
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 850 })
      assert.ok(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth), app + ' dialog overflow')
    }
    await click('Cancel setup')
    await click('Add agent')
  }
  await modal.getByText('Claude Code', { exact: true }).click()
  await modal.locator('code').filter({ hasText: 'claude mcp add --transport http' }).waitFor()
  await click('Cancel setup')
  await click('Add agent')
  await modal.getByText('Codex', { exact: true }).click()
  await modal.locator('code').filter({ hasText: 'codex mcp add' }).waitFor()
  assert.ok((await modal.innerText()).includes('--url ' + origin + '/mcp'))
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    assert.ok(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth))
    await modal.screenshot({ path: dir + '/mcp-instructions-' + width + '.png' })
  }
  // Exercise the real consent page in a second tab with a disposable native client.
  const redirect = 'http://127.0.0.1:45123/callback'
  const registration = await page.request.post(origin + '/register', {
    data: {
      redirect_uris: [redirect],
      token_endpoint_auth_method: 'none',
      client_name: 'Local test',
    },
  })
  const { client_id } = await registration.json()
  const verifier = randomBytes(32).toString('base64url')
  const consent = await page.context().newPage()
  await consent.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(redirect + '?')) return route.fulfill({ body: 'Returned to client' })
    return url.startsWith(origin + '/') ? route.continue() : route.abort()
  })
  await consent.goto(
    origin +
      '/authorize?' +
      new URLSearchParams({
        response_type: 'code',
        client_id,
        redirect_uri: redirect,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        state: 'sample',
        resource: origin + '/mcp',
      }),
  )
  await consent.getByText('sample-team/shopping-cart', { exact: true }).waitFor()
  await consent.screenshot({ path: dir + '/mcp-approval.png' })
  await consent.getByRole('button', { name: 'Allow access' }).click()
  await consent.getByText('Returned to client').waitFor()
  const code = new URL(consent.url()).searchParams.get('code')
  await consent.close()
  await modal.getByText(/Access approved/).waitFor()
  const exchange = await page.request.post(origin + '/token', {
    form: {
      grant_type: 'authorization_code',
      code,
      client_id,
      code_verifier: verifier,
      redirect_uri: redirect,
      resource: origin + '/mcp',
    },
  })
  assert.equal(exchange.status(), 200)
  const { access_token, refresh_token } = await exchange.json()
  const worker = new Client({ name: 'Local test', version: '1' })
  try {
    await worker.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + access_token } },
      }),
    )
    await worker.listTools()
    await modal
      .getByRole('status')
      .filter({ hasText: /Connected · Codex/ })
      .waitFor()
  } finally {
    await worker.close()
  }
  // A client can sign out while the original setup window is still open.
  const logout = await page.request.post(origin + '/revoke', {
    form: { client_id, token: refresh_token },
  })
  assert.equal(logout.status(), 200)
  await modal
    .getByRole('status')
    .filter({ hasText: /MCP disconnected/ })
    .waitFor()
  assert.doesNotMatch(await modal.innerText(), /Waiting for the first tool request|relay_status/)
  await click('Agent details')
  await modal.getByText('Reconnect', { exact: true }).waitFor()
  await modal.getByRole('button', { name: 'Close' }).click()
  await click('Add agent')
  await modal.getByText(/Use an agent key/).click()
  await modal.getByText('Generate key', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Free sign-in screen, installation help, repository search, local reviews, settings and return to existing workspace passed at loopback. Simulated GitHub and real Relay API.',
  )
} finally {
  await browser?.close()
  server.close()
  await db.close()
}
