import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { connect, hash, enqueue } from '../server/db.js'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { application } from '../server/app.js'
import { seed } from '../server/demo.js'
import { reserve } from '../server/leases.js'
import { publish } from '../server/intents.js'
import { acknowledge } from '../server/conflicts.js'
import { runOne } from '../server/worker.js'
const db = await connect()
await seed(db)
for (const [issue, op] of [
  [221, 'change'],
  [219, 'use'],
]) {
  const lease = await db.one("select id,agent from leases where repo='demo' and issue=$1", [issue])
  await db.tx((t) =>
    publish(t, 'demo', lease.agent, lease.id, { claims: [{ kind: 'api', key: '/session', op }] }),
  )
}
await db.all("update pulls set detail=detail || $1::jsonb where repo='demo' and num=247", [
  JSON.stringify({
    warnings: ['Check the refresh path together.'],
    probes: [{ number: 244, summary: 'Example input 100 produced 90 and 80.' }],
  }),
])
const server = application(db, true).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
let browser
const live = createServer()
try {
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  page.setDefaultNavigationTimeout(30000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Exercise the report view independently of the local runner and upload service.
  await page.route('**/api/repos/demo?activity=latest', async (route) => {
    const response = await route.fetch()
    const snapshot = await response.json()
    snapshot.watchReports = [
      {
        name: 'Codex',
        at: '2026-12-31T11:00:00.000Z',
        failed: true,
        message: 'Issues #221 and #219 failed together at 123abc and 789def.',
      },
      {
        name: 'Claude Code',
        at: '2026-12-31T10:00:00.000Z',
        failed: false,
        message: 'The previous pair passed.',
      },
    ]
    await route.fulfill({ response, json: snapshot })
  })
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('.map')
  assert.equal(await page.locator('meta[name="google-site-verification"]').count(), 0)
  const lab = await browser.newPage()
  const demoLab = await lab.goto(new URL('/login-lab.html', page.url()).href)
  assert.equal(demoLab.status(), 200)
  await lab.locator('#attempt').click()
  await lab.getByText('Welcome, Maya!', { exact: true }).waitFor()
  await lab.close()
  await page.evaluate(() => document.fonts.ready)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const wait = (s) => page.getByText(s, { exact: true }).first().waitFor()
  for (const width of [1440, 1024, 740, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 844 })
    await page.waitForTimeout(280)
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + width + '.png' })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText(/1 plan conflict · 1 competing pair/).waitFor()
  await page.getByText(/1 local failure report/).waitFor()
  await click('Review findings')
  await wait('Local agent reports')
  await wait('Failure reported')
  await wait('Issues #221 and #219 failed together at 123abc and 789def.')
  await wait('The previous pair passed.')
  await page.locator('time[datetime="2026-12-31T11:00:00.000Z"]').waitFor()
  await page.unroute('**/api/repos/demo?activity=latest')
  await wait('Work check blocked')
  assert.equal(await page.getByText('Work check blocked', { exact: true }).count(), 1)
  await page.getByRole('button', { name: /Issue #219 · use api/ }).click()
  await wait('Lease details')
  await click('Close')
  await wait('Check the refresh path together.')
  await wait('With #244 · Example input 100 produced 90 and 80.')
  await click('Review #247')
  await page
    .locator('dialog')
    .getByText(/Example input 100/)
    .waitFor()
  await click('Close')
  await click('View activity history')
  await wait('Repository activity')
  await page
    .locator('.activityLog')
    .getByText(/Plan conflict.*\/session/)
    .waitFor()
  await click('Review findings')
  await wait('Plan conflicts')
  await click('Menu')
  await click('File leases')
  await wait('Planned changes')
  await page
    .getByText(/Confirm the interface/)
    .first()
    .waitFor()
  await click('Menu')
  await click('Conflicts')
  const localFile = page.getByLabel('Open local comparison')
  const loadReport = async (data) =>
    localFile.setInputFiles({
      name: 'report.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  await loadReport({})
  await page.getByText(/Choose a valid RELAY/).waitFor()
  await loadReport({
    checkedAt: '2026-12-31T12:00:00.000Z',
    outcome: 'merge checks only',
    runs: 0,
    cases: ['main', 'feat/token-rotation', 'consumer'].map((ref, i) => ({
      ref,
      sha: String(i).repeat(40),
      test: 'not run',
    })),
    pairs: [
      {
        refs: ['feat/token-rotation', 'consumer'],
        outcome: 'clean merge only',
        dependencies: [
          {
            provider: 'feat/token-rotation',
            name: 'rotate',
            path: 'session.ts',
            op: 'change',
            caller: 'client.ts',
            line: 42,
          },
        ],
      },
    ],
  })
  await wait('client.ts:42')
  await page.locator('time[datetime="2026-12-31T12:00:00.000Z"]').waitFor()
  await page.getByText(/Stale or different head/).waitFor()
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
  await click('Clear report')
  await click('Compare fixes')
  await page.getByLabel('Prevent this file pair from racing again').check()
  await click('Pause #244 and link files')
  await wait('Waiting for agent acknowledgement')
  const paused = await db.one(
    `select l.id,l.agent,h.pause_id from leases l join holds h on h.repo=l.repo and h.branch=l.branch where h.repo='demo' and h.num=244`,
  )
  await db.tx((tx) => acknowledge(tx, 'demo', paused.agent, paused.id, { pauseId: paused.pause_id }))
  await db.all("update pulls set sha='updated' where repo='demo' and num=244")
  await page.reload()
  await page
    .getByText(/acknowledged the pause/)
    .first()
    .waitFor()
  await page.getByText(/The commit changed during this pause/).waitFor()
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + '/pause.png', fullPage: true })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await wait('Resume')
  await click('Resume')
  await click('Confirm')
  await wait('Compare fixes')
  await click('Menu')
  await click('Overview')
  await click('New lease')
  await page.locator('[name=issue]').fill('707')
  await page.locator('textarea').fill('src/session/')
  await click('Create lease')
  await page.locator('[role=alert]').waitFor()
  await page.getByLabel('Wait in line if files are busy').check()
  await click('Create lease')
  await wait('Waiting for files')
  await click('Cancel')
  await click('Confirm')
  await wait('Waiting request cancelled')
  await click('Menu')
  await click('Overview')
  await click('New lease')
  await page.locator('[name=issue]').fill('707')
  await page.locator('textarea').fill('newPath/customer.js')
  await page.locator('[name=section]').fill('updateAddress')
  await click('Create lease')
  await wait('Lease details')
  await page.getByText(/Shared file · updateAddress/).waitFor()
  await click('Release lease')
  await click('Confirm release')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.setViewportSize({ width: 1320, height: 870 })
  await click('Expand map')
  await click('Close map')
  await page.keyboard.press('Control+k')
  await page.locator('dialog input').fill('248')
  await page.locator('dialog input').press('Enter')
  await wait('Verification report')
  await click('Close')
  await click('View all')
  await click('Blocked')
  assert.equal(await page.locator('button.trow').count(), 2)
  await click('Agents')
  await click('Add agent')
  await page.locator('dialog input').fill('Browser tester')
  await page.getByLabel('Key lifetime').selectOption('1')
  await click('Generate key')
  await wait('Agent key')
  await page
    .locator('dialog')
    .getByText(/^Key expires /)
    .waitFor()
  await click('Close')
  await page.locator('.agentCard').filter({ hasText: 'Browser tester' }).click()
  await click('Replace key')
  await page.getByLabel('Key lifetime').selectOption('24')
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(await page.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth))
    if (process.env.SHOTS)
      await page.screenshot({ path: process.env.SHOTS + '/replace-' + width + '.png' })
  }
  await click('Confirm replacement')
  await wait('Agent key')
  await click('Close')
  assert.equal(
    (await db.one("select key_version from agents where name='Browser tester'")).key_version,
    2,
  )
  await db.all(`insert into events(repo,kind,message,at)
   select 'demo','lease','Codex Blue reserved cart.js for #'||n,now()-n*interval '1 minute'
   from generate_series(510,1,-1) n`)
  await click('Activity log')
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.locator('.activityLog .listitem').first().waitFor()
  await page.getByLabel('Search messages').fill('Codex Blue')
  await page.getByLabel('Time period').selectOption('1')
  await page.getByLabel('Event type').selectOption('lease')
  assert.ok(await page.getByRole('button', { name: 'Export all matches' }).isDisabled())
  await click('Apply')
  await wait('1–50 of 510 events')
  await page.getByRole('button', { name: 'Older' }).first().click()
  await wait('51–100 of 510 events')
  assert.match(
    await page.locator('.activityLog .listitem').first().innerText(),
    /Codex Blue reserved cart.js for #51/,
  )
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    if (process.env.SHOTS)
      await page.screenshot({ path: process.env.SHOTS + '/activity-' + width + '.png' })
  }
  const download = page.waitForEvent('download')
  await click('Export all matches')
  const file = await download
  assert.equal(file.suggestedFilename(), 'relay-events.json')
  const entries = JSON.parse(
    await (await import('node:fs/promises')).readFile(await file.path(), 'utf8'),
  )
  assert.equal(entries.length, 510)
  assert.equal(entries.at(-1).message, 'Codex Blue reserved cart.js for #510')
  await page.getByRole('button', { name: 'Newer' }).first().click()
  await wait('1–50 of 510 events')
  await click('Reset')
  await page.getByRole('button', { name: 'Refresh', exact: true }).waitFor()
  await click('Settings')
  await page.getByLabel('Pause new leases and renewals').check()
  await click('Save policy')
  await wait('Manage settings')
  // Exercise the live-mode dashboard on loopback with a synthetic admin session.
  live.listen(0, '127.0.0.1')
  await once(live, 'listening')
  const origin = 'http://127.0.0.1:' + live.address().port
  Object.assign(process.env, { ORIGIN: origin, MODEL_NAME: '', MODEL_KEY: '', MODEL_URL: '' })
  Object.assign(process.env, {
    BILLING_MODE: 'stripe',
    STRIPE_LIVE: 'false',
    STRIPE_PRICE_ID: 'price_browser',
    AI_CALLS_PER_PERIOD: '500',
    DAILY_MODEL_CALLS: '100',
  })
  // The fixture cannot contact Stripe. Exercise the same paid-plan UI a hosted admin sees.
  const owner = 'dummy-owner_123456789'
  Object.assign(process.env, { MODE: 'live', RELAY_GOOGLE_SITE_VERIFICATION: owner })
  live.on('request', application(db, false, undefined, {}))
  for (const path of ['/', '/index.html?google-site-verification=untrusted']) {
    const home = await page.request.get(origin + path)
    assert.equal(home.status(), 200)
    assert.match(home.headers()['cache-control'], /no-store/)
    assert.ok(home.headers()['content-security-policy'])
    assert.equal(home.headers()['set-cookie'], undefined)
    const html = await home.text()
    assert.equal(html.split(owner).length, 2)
    assert.ok(html.split('</head>')[0].includes(owner))
    assert.ok(!html.includes('untrusted'))
  }
  const alias = await page.request.get(origin + '/', {
    headers: { Host: 'alias.example.org', 'X-Forwarded-Host': new URL(origin).host },
  })
  assert.equal(alias.status(), 200)
  assert.ok(!(await alias.text()).includes(owner))
  for (const path of ['/login-lab.html', '/login-lab.js']) {
    const denied = await page.request.get(origin + path)
    assert.equal(denied.status(), 401)
    assert.match(denied.headers()['cache-control'], /no-store/)
    if (path.endsWith('.html')) assert.match(await denied.text(), /Return to Relay/)
  }
  assert.equal((await page.request.get(origin + '/missing-page')).status(), 404)
  await page.goto(origin + '/?signin=cancelled')
  assert.equal(
    await page.locator('head meta[name="google-site-verification"]').getAttribute('content'),
    owner,
  )
  await page.getByRole('alert').filter({ hasText: 'You cancelled GitHub sign-in' }).waitFor()
  assert.equal(page.url(), origin + '/')
  assert.equal(
    await page.getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href'),
    '/auth/github',
  )
  const repo = { id: '708', installation: '77', name: 'small-team/shop', branch: 'main' }
  const invited = await browser.newPage({ viewport: { width: 320, height: 800 } })
  await invited.route(origin + '/api/me', (route) =>
    route.fulfill({
      json: {
        login: 'kim',
        userId: '7',
        stagingReviewer: true,
        repos: [],
        connected: [],
        install: null,
        billing: null,
      },
    }),
  )
  await invited.goto(origin)
  await invited.getByRole('heading', { name: 'Review access pending' }).waitFor()
  assert.equal(await invited.getByRole('link', { name: 'Install the GitHub App' }).count(), 0)
  assert.equal(await invited.getByRole('button', { name: 'Connect repository' }).count(), 0)
  assert.equal(
    await invited.getByRole('link', { name: 'Refresh GitHub access' }).getAttribute('href'),
    '/auth/github',
  )
  assert.equal(await invited.evaluate(() => document.documentElement.scrollWidth), 320)
  if (process.env.SHOTS)
    await invited.screenshot({ path: process.env.SHOTS + '/invite-320.png', fullPage: true })
  await invited.close()
  await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
    hash('browser'),
    JSON.stringify({ login: 'sam', userId: '2', repos: [repo] }),
  ])
  await page.context().addCookies([{ name: 'sid', value: 'browser', url: origin }])
  const hostedLab = await page.goto(origin + '/login-lab.html')
  assert.equal(hostedLab.status(), 200)
  assert.match(hostedLab.headers()['cache-control'], /no-store/)
  assert.equal(hostedLab.headers()['x-robots-tag'], 'noindex')
  await page.locator('#attempt').click()
  await page.getByText('Welcome, Maya!', { exact: true }).waitFor()
  await page.goto(origin)
  await wait('Signed in as @sam')
  await click('Sign out everywhere')
  await click('Cancel')
  const ai = page.getByRole('radio', { name: /AI-assisted review/ })
  await ai.waitFor()
  assert.equal(await ai.isDisabled(), true)
  Object.assign(process.env, {
    MODEL_NAME: 'Reviewer',
    MODEL_KEY: 'test',
    MODEL_URL: 'https://provider.example.org/chat',
  })
  await page.reload()
  await page.getByText('https://provider.example.org', { exact: true }).waitFor()
  assert.equal(await page.getByRole('radio', { name: /Local checks/ }).isChecked(), true)
  await page.getByLabel('GitHub repository').selectOption(repo.id)
  const mixed = page.getByLabel('Accept pull requests without reservations')
  assert.equal(await mixed.isChecked(), false)
  await mixed.check()
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 940 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    if (process.env.SHOTS)
      await page.screenshot({ path: process.env.SHOTS + '/setup-' + width + '.png', fullPage: true })
  }
  await page.getByRole('button', { name: /Connect repository/ }).click()
  await page.waitForSelector('.map')
  assert.equal((await db.one("select mixed from repos where id='708'")).mixed, true)
  assert.equal((await db.one("select verifier from repos where id='708'")).verifier, 'core')
  await wait('Connect two agents to small-team/shop')
  await db.all("insert into github_limits values ('77',now()+interval '2 minutes',1)")
  await page.reload()
  await click('View queue')
  await page
    .locator('dialog')
    .getByText(/GitHub is limiting requests/)
    .waitFor()
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(await page.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth))
    if (process.env.SHOTS)
      await page.screenshot({ path: process.env.SHOTS + '/delay-' + width + '.png' })
  }
  await click('Close')
  await db.all("delete from github_limits where installation='77'")
  await page.reload()
  await wait('System online')
  await click('Add agent')
  await page.locator('dialog input').fill('Codex Blue')
  await click('Generate key')
  await wait('Waiting for first contact')
  await page.getByRole('link', { name: 'Download relay.js' }).waitFor()
  await click('Close')
  const agent = await db.one("select id from agents where repo='708'")
  const { lease } = await db.tx((t) => reserve(t, repo.id, { issue: 1, paths: ['cart.js'] }, agent.id))
  const pr = {
    number: 42,
    state: 'open',
    title: 'Calculate total',
    body: 'Fixes #1',
    user: { id: 4 },
    changed_files: 1,
    head: { repo: { id: 708 }, ref: lease.branch, sha: '0123456789' },
    base: { repo: { id: 708 }, ref: 'main', sha: 'base' },
  }
  const checks = []
  const proposals = [pr]
  const client = async () => async (path, method, data) => {
    if (path.startsWith('/pulls?')) return proposals
    if (path === '/pulls/44') return proposals[1]
    if (path === '/pulls/' + pr.number) return pr
    if (path.startsWith('/pulls/' + pr.number + '/files?') || path.startsWith('/pulls/44/files?'))
      return [
        {
          filename: path.startsWith('/pulls/44/') ? 'preview.js' : 'cart.js',
          status: 'added',
          additions: 1,
          deletions: 0,
          patch: '@@ -0,0 +1 @@\n+const total = Math.round(price - discount)',
        },
      ]
    if (path === '/issues/1') return { number: 1, state: 'open', title: 'Round totals after discounts' }
    if (path === '/check-runs') return { id: checks.push(data) }
    if (method === 'PATCH') return Object.assign(checks.at(-1), data)
    throw Error(path)
  }
  async function checkReview(expected) {
    await db.all("update jobs set due=now() where repo='708'")
    await runOne(db, client)
    assert.equal(await db.one("select error from jobs where repo='708'"), undefined)
    assert.equal(checks.at(-1).conclusion, expected)
  }
  await checkReview('failure')
  await page.reload()
  await page.getByText('Calculate total', { exact: true }).first().click()
  const confirm = page.getByRole('button', { name: 'Confirm review and recheck' })
  await confirm.waitFor()
  assert.equal(await confirm.isDisabled(), true)
  await page.locator('dialog textarea').fill('Checked totals and rounding in tests')
  await confirm.click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.equal((await db.one("select actor from attestations where repo='708'")).actor, 'sam')
  await checkReview('success')
  await click('Settings')
  const protection = '**/api/repos/708/protection'
  await page.route(protection, (route) =>
    route.fulfill({ json: { protected: false, rulesAvailable: false } }),
  )
  await click('Check active rules')
  await page.getByText(/GitHub reports this branch is unprotected/).waitFor()
  await page.unroute(protection)
  await page.route(protection, (route) =>
    route.fulfill({
      json: {
        rulesAvailable: true,
        complete: true,
        check: true,
        strict: true,
        pull: true,
        queue: false,
      },
    }),
  )
  await click('Check active rules')
  await page.getByText('Up-to-date branch required for Relay').waitFor()
  assert.equal(await page.getByText(/GitHub reports this branch is unprotected/).count(), 0)
  assert.equal(await mixed.isChecked(), true)
  await wait('AI subscription · Test mode')
  await page.getByLabel('Daily AI request limit').fill('12')
  await click('Save daily limit')
  await wait('Daily limit saved.')
  assert.equal((await db.one("select model_limit from repos where id='708'")).model_limit, 12)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/billing.png' })
  await page.setViewportSize({ width: 1280, height: 940 })
  await mixed.uncheck()
  await page.getByLabel('Compare drafts only when ready').check()
  await ai.check()
  await click('Save review method')
  await wait('Review method saved. Rechecking open changes.')
  await page.getByText(/AI review is on hold. Activate the plan/).waitFor()
  await checkReview('failure')
  assert.match(checks.at(-1).output.summary, /active subscription/)
  assert.equal((await db.one("select verifier from repos where id='708'")).verifier, 'model')
  assert.equal((await db.one("select mixed from repos where id='708'")).mixed, false)
  assert.equal((await db.one("select ready_only from repos where id='708'")).ready_only, true)
  assert.equal(await db.one("select actor from attestations where repo='708'"), undefined)
  await page.getByRole('radio', { name: /Local checks/ }).check()
  await mixed.check()
  await click('Save review method')
  await page.getByRole('button', { name: 'Save review method', disabled: true }).waitFor()
  await page.getByLabel('Allow reviewers with GitHub write access').check()
  await page.getByLabel('Require a different reviewer for every pull request').check()
  await click('Save team access')
  await wait('Team access updated.')
  assert.equal(
    (await db.one("select independent_review from repos where id='708'")).independent_review,
    true,
  )
  await checkReview('failure')
  // A reinstall keeps the earlier payer's portal accessible without mixing up the two accounts.
  const oldAccount = 'b1704c73-e557-4027-9a07-d54275429eab'
  const newAccount = 'e91141f7-3d7f-40e0-a2f4-c82dd962c241'
  await db.all(
    `insert into subscriptions(id,repo,installation,live,payer,customer,checkout_key,state,price,period_start,period_end,checked)
     values ($1,'708','76',false,'2','cus_old',$1,'active','price_browser',now(),now()+interval '1 month',now()),
            ($2,'708','77',false,'2','cus_current',$2,'active','price_browser',now(),now()+interval '1 month',now())`,
    [oldAccount, newAccount],
  )
  await page.route('**/api/billing/*/portal', (route) =>
    route.fulfill({ status: 409, json: { error: 'Test portal' } }),
  )
  await page.reload()
  await page.getByText(/Check for recurring payments/).waitFor()
  for (const [name, id] of [
    ['Check previous installation #76 · active', oldAccount],
    ['Manage subscription and invoices', newAccount],
  ]) {
    const request = page.waitForRequest('**/api/billing/*/portal')
    await click(name)
    assert.equal((await request).url(), origin + '/api/billing/' + id + '/portal')
  }
  console.log('Previous and current installations opened separate billing portals.')
  await page.locator('.profile').click()
  await click('Sign out everywhere')
  await click('Cancel')
  await click('Close')
  await db.all("insert into sessions values($1,$2,now()+interval '15 minutes',clock_timestamp())", [
    hash('writer'),
    JSON.stringify({ login: 'kim', userId: '7', repos: [{ ...repo, role: 'reviewer' }] }),
  ])
  // Keep the author in a separate browser session while the writer requests changes.
  await db.all("insert into sessions values($1,$2,now()+interval '15 minutes')", [
    hash('author'),
    JSON.stringify({ login: 'dev', userId: '4', repos: [repo] }),
  ])
  const author = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await author.context().addCookies([{ name: 'sid', value: 'author', url: origin }])
  await author.goto(origin)
  await author.getByText('Calculate total', { exact: true }).first().click()
  await author.getByText('Ask another reviewer to confirm this pull request.').waitFor()
  assert.equal(await author.locator('dialog textarea').count(), 0)
  await page.context().addCookies([{ name: 'sid', value: 'writer', url: origin }])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await wait('Team reviews')
  await wait('Review this revision')
  assert.equal(await page.getByRole('button', { name: 'Settings' }).count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/team.png', fullPage: true })
  await page.locator('article textarea').fill('Original review draft')
  await click('Request changes')
  assert.equal(await page.locator('article textarea').inputValue(), '')
  await page.locator('article textarea').fill('Add an empty cart case to the rounding tests.')
  await click('Back to confirmation')
  assert.equal(await page.locator('article textarea').inputValue(), 'Original review draft')
  await click('Request changes')
  assert.equal(
    await page.locator('article textarea').inputValue(),
    'Add an empty cart case to the rounding tests.',
  )
  await click('Send change request')
  await wait('Changes requested. Rechecking the revision.')
  await checkReview('failure')
  await author.reload()
  await author.getByText('Calculate total', { exact: true }).first().click()
  await author.getByText('Changes requested by kim').waitFor()
  assert.equal(await author.getByRole('button', { name: 'Withdraw request' }).count(), 0)
  await page.reload()
  await wait('Changes requested by kim')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + '/correction.png', fullPage: true })
  await click('Withdraw request')
  await click('Confirm withdrawal')
  await wait('Request withdrawn. Rechecking the revision.')
  await checkReview('failure')
  await page.reload()
  await wait('Review this revision')
  await author.close()
  await page.locator('article textarea').fill('Reviewed price rounding with a discount.')
  await confirm.click()
  await wait('Confirmation recorded. Rechecking the revision.')
  assert.equal((await db.one("select actor from attestations where repo='708'")).actor, 'kim')
  await checkReview('success')
  // A new forked proposal has no agent, branch reservation or issue reference.
  pr.head = { repo: { id: 709 }, ref: 'docs/fix', sha: 'fedcba4321' }
  pr.number = 43
  pr.title = 'Allow a discount code'
  pr.body = 'Make discounts optional'
  await enqueue(db, repo.id)
  await checkReview('failure')
  await page.reload()
  await page.getByText(/Fork · Local review only/).waitFor()
  await page.locator('article textarea').fill('Checked discounts and the empty input case.')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/fork.png', fullPage: true })
  await confirm.click()
  await wait('Confirmation recorded. Rechecking the revision.')
  await checkReview('success')
  proposals.push({
    ...pr,
    number: 44,
    title: 'Preview the price',
    head: { ...pr.head, ref: 'preview', sha: 'abcde12345' },
  })
  await enqueue(db, repo.id)
  await checkReview('failure')
  await page.reload()
  const review = page.locator('article').filter({ hasText: '#43 · Allow a discount code' })
  const override = review.getByRole('button', { name: 'Override overlap and recheck' })
  await override.waitFor()
  assert.ok(await override.isDisabled())
  await review
    .getByLabel(/Why is the overlap safe/)
    .fill('Preview and purchase run separately. Combined test passed.')
  await override.click()
  await wait('Confirmation recorded. Rechecking the revision.')
  await checkReview('success')
  await page.reload()
  await wait('Overlap overridden by kim')
  await wait('Review this overlap')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  console.log('Repository setup, local confirmation, provider selection and policy change passed.')
  await page.setViewportSize({ width: 320, height: 844 })
  await click('Sign out everywhere')
  await page.getByText(/Sign @kim out of Relay/).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/signout.png' })
  await click('Confirm sign out everywhere')
  await wait('Continue with GitHub')
  assert.equal((await page.request.get(origin + '/login-lab.html')).status(), 401)
  assert.equal(await db.one('select id from sessions where id=$1', [hash('writer')]), undefined)
  assert.ok(await db.one('select id from sessions where id=$1', [hash('browser')]))
  assert.ok(await db.one("select id from agents where repo='708' and not revoked"))
  console.log('Cancelled sign-in, admin and reviewer sign-out controls, and session isolation passed.')
  assert.deepEqual(errors, [])
  console.log(
    'Responsive layouts, conflict decision, lease rejection and release, search, map, filters, credentials and pause passed.',
  )
} finally {
  live.close()
  await browser?.close()
  server.close()
  await db.close()
}
