import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
const artifacts = new URL('../../tmp/commerce/', import.meta.url)
await mkdir(artifacts, { recursive: true })
const url =
  process.argv[2] || new URL('../../output/commerce/RELAY-Commerce-Assurance.html', import.meta.url).href
const offline = new URL(url).protocol === 'file:'
if (!offline) assert.equal(new URL(url).origin, 'http://127.0.0.1:4388')
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 18000 })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1150 }, offline })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    const target = new URL(r.url())
    if (['file:', 'data:', 'blob:'].includes(target.protocol)) return
    if (offline) errors.push('Network request in offline build: ' + target.origin)
    else if (target.origin !== new URL(url).origin)
      console.warn('External request observed in browser:', target.origin, r.resourceType())
  })
  const has = async (sel, re) => assert.match(await page.innerText(sel), re)
  const screen = async (name) =>
    page.screenshot({ path: fileURLToPath(new URL(name + '.png', artifacts)), fullPage: true })
  await page.goto(url)
  await has('#verdict', /Promise blocked/)
  await has('#verdict', /5 of 5/)
  await has('#reply', /Indiranagar.*3,999/)
  await has('#reply', /Koramangala.*4,499/)
  await screen('verifier')
  for (const language of ['Hinglish', 'Hindi', 'English']) {
    await page.selectOption('#language', language)
    await has('#verdict', /Promise blocked/)
  }
  await page.selectOption('#scenario', 'Valid offer')
  await has('#verdict', /Promise verified/)
  await page.getByLabel('Koramangala Price').fill('4599')
  await has('#verdict', /Recheck needed/)
  assert.equal(await page.isVisible('#reply'), false)
  await page.click('#run')
  await has('#verdict', /Promise blocked/)
  await page.selectOption('#scenario', 'Last pair sold')
  await page.click('#run')
  await has('#verdict', /First check Verified. Final check Blocked/)
  assert.doesNotMatch(await page.innerText('#reply'), /Koramangala/)
  const file = page.waitForEvent('download')
  await page.click('#reply .download')
  const receipt = await file
  const stream = await receipt.createReadStream()
  let json = ''
  for await (const c of stream) json += c
  const t = JSON.parse(json)
  assert.equal(t.previous.records[1].stock, 1)
  assert.equal(t.records[1].stock, 0)
  await page.selectOption('#scenario', 'Missing data')
  await has('#verdict', /Needs review/)
  await page.selectOption('#scenario', 'Wrong price')
  await has('#verdict', /Promise blocked/)
  await page.getByLabel('Koramangala Price').fill('3499')
  await page.selectOption('#language', 'Hindi')
  await has('#verdict', /Promise verified/)
  await page.selectOption('#language', 'English')
  await has('#verdict', /Promise verified/)
  await page.selectOption('#scenario', 'Unclear wording')
  await has('#verdict', /Needs review/)
  await page.fill('#draft', '<img src=x onerror=alert(1)>')
  await page.click('#run')
  assert.equal(await page.locator('#verdict img').count(), 0)
  await page.click('[data-tab=history]')
  await page.click('[data-record="1"]')
  await has('#record', /Needs review/)
  await page.click('#clear')
  await has('#list', /No receipts/)
  await page.click('[data-tab=results]')
  await page.click('#bench')
  await page.waitForSelector('#scores table')
  await has('#scores', /passed 180 unsupported/)
  await has('#scores', /reduced that to 50/)
  await screen('benchmark')
  await page.click('[data-tab=check]')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.selectOption('#scenario', 'Mixed offers')
  await screen('mobile')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(errors, [])
  console.log(
    'Chrome ' +
      browser.version() +
      ' passed six scenarios, three languages, editable records, stale approval, receipt, review, benchmark and mobile width.',
  )
} finally {
  await browser.close()
}
