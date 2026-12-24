import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const url=process.argv[2]||'http://127.0.0.1:4362/'
const dir='test-results/recruiter/'+(process.argv[2]?'public':'local')
fs.mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({viewport:{width:1360,height:900},acceptDownloads:true})
const errors=[]
page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
page.on('request',r=>{
 const u=new URL(r.url())
 if(!u.protocol.startsWith('http'))return
 // Check this app's routes and connected services. Ignore unrelated browser software.
 if(u.origin===new URL(url).origin&&r.method()==='POST'&&u.pathname.startsWith('/cdn-cgi/challenge-platform/')){
   console.log('Cloudflare browser check on hosting origin')
   return
 }
 if(u.origin===new URL(url).origin&&(/^\/(api|auth)\//.test(u.pathname)||r.method()!=='GET'))errors.push('Unexpected backend request '+r.method()+' '+r.resourceType())
 if(/(^|\.)(github\.com|stripe\.com|onrender\.com|openai\.com)$/.test(u.hostname))errors.push('Unexpected external service')
})
page.on('response',r=>{if(new URL(r.url()).origin===new URL(url).origin&&r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)})
page.setDefaultTimeout(6500);page.setDefaultNavigationTimeout(30000)
const click=name=>page.getByRole('button',{name,exact:true}).first().click()
const wait=s=>page.getByText(s,{exact:true}).first().waitFor()
const nav=async name=>{
 if(await page.locator('button.mobile').isVisible())await click('Menu')
 await page.locator('aside .nav').filter({hasText:name}).first().click()
 await page.getByRole('heading',{name,exact:true,level:1}).waitFor()
}
const row=n=>page.locator('button.trow').filter({hasText:'#'+n}).click()
const shot=name=>page.screenshot({path:dir+'/'+name+'.png',fullPage:true})
async function lease(path,issue=707){
 await click('New lease');await page.locator('[name=issue]').fill(String(issue))
 await page.locator('[name=paths]').fill(path);await click('Create lease')
}
try{
 const res=await page.goto(url);assert.equal(res.status(),200)
 await page.waitForSelector('.map');await page.evaluate(()=>document.fonts.ready)
 console.log('Loaded',new URL(page.url()).origin,await page.locator('script[type="module"][src*="dashboard/"]').first().getAttribute('src'),browser.version())
 for(const width of [1360,1024,768,390,320]){
 await page.setViewportSize({width,height:900});await shot('overview'+width)
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
 }
 for(const t of ['Conflicts','File leases','Agents','Activity log','Settings','Quick start','Pull requests']){
 await nav(t)
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320,t)
 }
 console.log('Five overview widths + 320px navigation OK')
 await nav('Conflicts');await click('Compare fixes')
 await page.getByLabel('Prevent this file pair from racing again').check();await click('Pause #244 and link files')
 await wait('Waiting for agent acknowledgement')
 await page.waitForTimeout(1700);await page.reload();await page.getByText(/acknowledged the pause/).first().waitFor()
 await shot('paused');await nav('File leases')
 await page.locator('button.listitem').filter({hasText:'src/session/renew.ts'}).click()
 await click('Release lease');await click('Confirm release')
 await lease('src/session/');assert.match(await page.locator('[role=alert]').innerText(),/linked/)
 await page.getByLabel('Wait in line if files are busy').check();await click('Create lease')
 await wait('Cancel');await click('Cancel');await click('Confirm')
 await nav('Conflicts');await click('Resume');await click('Confirm');await wait('Compare fixes')
 await click('Remove');await click('Confirm')
 await nav('File leases');await lease('src/auth/',721);await page.locator('[role=alert]').waitFor()
 await page.getByLabel('Wait in line if files are busy').check();await click('Create lease');await wait('Cancel')
 await page.locator('button.listitem').filter({hasText:'src/auth/refresh.ts'}).click()
 await click('Release lease');await click('Confirm release')
 await page.locator('button.listitem').filter({hasText:'Issue #721'}).click();await click('Extend 30 min')
 console.log('Pause, STOP receipt, linked files, cancel, resume, release, handoff and renewal OK')
 await page.setViewportSize({width:1360,height:920})
 await nav('Overview');await click('Expand map');await click('Close map')
 await page.keyboard.press('Control+k');await page.locator('dialog input').fill('248');await page.locator('dialog input').press('Enter')
 await wait('Verification report');await click('Close')
 await click('Notifications');await click('Close')
 await nav('Agents');await click('Add agent');await page.locator('dialog input').fill('Aster')
 await page.getByLabel('Key lifetime').selectOption('1');await click('Generate key');await wait('Agent key');await click('Close')
 const agent=page.locator('.agentCard').filter({hasText:'Aster'})
 await agent.click();await click('Replace key');await page.getByLabel('Key lifetime').selectOption('24')
 await click('Confirm replacement');await wait('Agent key');await click('Close')
 await agent.click();await click('Revoke agent');await click('Confirm revocation');await agent.waitFor({state:'detached'})
 await nav('Activity log');await click('Older');await click('Newer')
 await page.getByLabel('Search messages').fill('Aster');await click('Apply');await wait('1–3 of 3 events')
 const file=page.waitForEvent('download');await click('Export all matches')
 assert.equal(JSON.parse(fs.readFileSync(await (await file).path())).length,3)
 console.log('Map, Ctrl+K, notifications, temporary keys, rotation, revocation, activity search, pagination and JSON export OK')
 await nav('Settings');await shot('settings');await click('Check active rules');await page.getByText(/Relay check tied to this app/).waitFor()
 await page.getByLabel('Pause new leases and renewals').check();await click('Save policy');await wait('Manage settings')
 await page.getByLabel('Pause new leases and renewals').uncheck();await click('Save policy')
 await page.getByLabel('Allow reviewers',{exact:false}).check();await page.getByLabel('Require a different reviewer',{exact:false}).check()
 await click('Save team access');await wait('Open reviewer inbox')
 await nav('Pull requests');await row(245);await wait('Ask another reviewer to confirm this pull request.');await click('Close')
 await row(246);await page.getByText('Inspect sample changes').click();await click('Back to Relay')
 await click('Request changes');await page.locator('dialog textarea').fill('Please add a fallback image.');await click('Send change request')
 await row(246);await click('Withdraw request');await click('Confirm withdrawal')
 await row(246);await page.locator('dialog textarea').fill('Checked image dimensions and lazy loading.');await click('Confirm review and recheck')
 await row(246);await wait('Confirmed by Alex Morgan');await click('Close')
 await nav('Settings');await click('Open reviewer inbox');await wait('Team reviews');await click('Return to dashboard')
 await wait('Lease policy');await click('Activate demo plan');await wait('Simulate cancellation or renewal')
 
 await page.locator('input[name=verifier]').last().check();await click('Save review method');await wait('Review method saved. Rechecking open changes.')
 await nav('Pull requests');await click('Recheck all');await page.waitForTimeout(1500);await row(246);await wait('Review this revision');await click('Close')
 console.log('Settings, branch rules, author check, change request, withdrawal, approval, reviewer inbox, demo billing and model recheck OK')
 await page.locator('.repo').click();await page.getByText('acme / inventory').click();await click('Enable reviews')
 await page.locator('.repo').filter({hasText:'inventory'}).waitFor()
 await page.locator('.sandbox').click();await click('Reset demo');await click('Reset demo')
 await page.waitForSelector('.map');await page.locator('.repo').filter({hasText:'storefront'}).waitFor()
 await nav('Conflicts');const link=await page.getByText('Try a checkout conflict').locator('..').locator('..').getAttribute('href')
 await page.goto(new URL(link,url).href);await page.waitForSelector('.board')
 await page.click('a[href="#lab"]');await click('Run 50 cases');await wait('33%')
 await page.locator('.brand').click();await page.waitForSelector('.map')
 assert.deepEqual(errors,[])
 console.log('Repository setup, reset, companion playground OK. PASS')
}catch(e){await shot('failure');console.error(e.message);console.error((await page.locator('body').innerText()).slice(-650));process.exitCode=1}
finally{await browser.close()}



