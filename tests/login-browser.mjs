import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  page.setDefaultNavigationTimeout(30000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const url = process.argv.includes('--demo')
    ? 'http://127.0.0.1:4310/login-lab.html'
    : pathToFileURL(resolve('Relay-login-lab.html')).href
  // Test in an isolated browser with no external network dependencies.
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === new URL(url).origin
      ? route.continue()
      : route.abort(),
  )
  await page.goto(url)
  const click = (s) => page.locator(s).click()
  const has = async (s, text) => assert.ok((await page.locator(s).innerText()).includes(text), text)
  for (const width of [1180, 910, 740, 390, 320]) {
    await page.setViewportSize({ width, height: 840 })
    const fits = async () =>
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    await click('#reset')
    for (const i of [0, 1, 2]) {
      await click('#attempt')
      await has('#screen', i === 2 ? 'Sign-in denied' : 'Welcome, Maya!')
      await has('#badges', i === 2 ? 'Overlap' : 'Verified')
      await fits()
      if (i === 2 && process.env.SHOTS && [1180, 390].includes(width)) {
        await page.screenshot({
          path: resolve(process.env.SHOTS, 'login-' + width + '.png'),
          fullPage: true,
        })
      }
      await click('#next')
    }
    for (const side of ['A', 'B']) {
      await click('[data-keep="' + side + '"]')
      await has('#report', 'One paused, one still flagged')
      await click('summary')
      await has('tbody', 'STOP')
      await has('tbody', 'COORDINATE')
      await fits()
      await click('summary')
      await click('#next')
      await has('#badges', 'Verified')
      await click('#attempt')
      await has('#screen', 'Welcome, Maya!')
      await fits()
      await click('#next')
    }
    console.log('Verified login variants, both decisions and retry at', width)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
