// Capture only the sample controls. No connected app, account or live data.
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dest='tmp/film/art'
await mkdir(dest,{recursive:true})
const vite=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},cacheDir:'tmp/teaser/vite'})
let browser
try {
  await vite.listen()
  const origin='http://127.0.0.1:'+vite.httpServer.address().port
  browser=await chromium.launch({channel:'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1480,height:1100},deviceScaleFactor:2})
  page.setDefaultTimeout(60000)
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
  await page.goto(origin+'/demo.html')
  await page.locator('.stage').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await page.addStyleTag({content:'body,html { background: transparent !important } .stage { box-shadow:none !important } * {transition:none !important}'})
  async function snap(key,selector='.stage') {
    const elem=page.locator(selector)
    await page.mouse.move(0,0)
    const box=await elem.boundingBox()
    const buttons=await elem.locator('button').evaluateAll(btns=>btns.map(b=>{
      const {x,y,width,height}=b.getBoundingClientRect()
      return [b.innerText,x+width/2,y+height/2]
    }))
    console.log(key,box.width,box.height,buttons.map(([name,x,y])=>[name,Math.round(x-box.x),Math.round(y-box.y)]))
    await elem.screenshot({path:dest+'/ts'+key+'.png',omitBackground:true,animations:'disabled'})
  }
  await snap('map')
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('Reservations')
  await click('Reserve for Gold')
  await click('Split by function')
  await snap('split')
  await click('Try the other choice')
  await snap('blocked')
  await click('Queue Gold')
  await snap('queue')
  await click('Release Blue’s file')
  await snap('handoff')
  assert.match(await page.locator('.decision').innerText(),/Gold took over automatically/)
  await click('Combined changes')
  await snap('pair0')
  await click('Run combined test')
  await snap('pair1')
  assert.equal(await page.locator('.receipt strong').nth(1).innerText(),'$81')
  await click('Keep cart discount')
  await snap('pair2')
  assert.equal(await page.locator('.receipt strong').nth(1).innerText(),'$90')
  console.log('Sample checkout passed. Combined $81. Cart only $90.')
} finally {
  await browser?.close()
  await vite.close()
}
