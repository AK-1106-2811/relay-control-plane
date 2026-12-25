import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { application } from '../server/app.js'
import { connect } from '../server/db.js'
import { seed } from '../server/demo.js'
const db = await connect()
await seed(db)
const server = application(db, true).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true })
  const p = await browser.newPage()
  p.setDefaultTimeout(15000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('http://127.0.0.1:' + server.address().port)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await click('Runs')
  await click('New assignment')
  await click('Request approval')
  await click('New assignment')
  await click('Request approval')
  await p.getByText(/No second run was created/).waitFor()
  await click('Approve & reserve')
  await click('Preview files')
  await click('Start simulation')
  await click('Review changes')
  await p.getByText(/price \* 0.9/).waitFor()
  for (const width of [1280, 390, 320]) {
    await p.setViewportSize({ width, height: 900 })
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width))
    if (process.env.RUN_SCREENSHOTS)
      await p.screenshot({ path: 'tmp/run-' + width + '.png', fullPage: true })
  }
  const download = p.waitForEvent('download')
  await click('Approve & download patch')
  assert.match((await download).suggestedFilename(), /\.patch$/)
  await click('Stop')
  await p.getByLabel(/Reason for ending/).fill('Trial completed')
  await click('Confirm stop')
  await p.getByText(/No matching runs/).waitFor()
  assert.deepEqual(errors, [])
  console.log('Browser run, draft, export and stop passed at desktop and mobile widths.')
} finally {
  await browser?.close()
  server.close()
  await db.close()
}
