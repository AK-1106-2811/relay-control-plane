// Build the real dashboard as an isolated, static demo. Run from RELAY's root.
// Only public assets belong in the dedicated Sites checkout.
import {build} from 'vite'
import react from '@vitejs/plugin-react'
import {readFile,cp,realpath} from 'node:fs/promises'
import {connect} from '../server/db.js'
import {seed} from '../server/demo.js'
import {snapshot} from '../server/leases.js'
import {template} from '../server/protection.js'

const root=await realpath('.')
const db=await connect()
let data
try{
 await seed(db)
 data=await snapshot(db,'demo')
}finally{await db.close()}
const source=await readFile('server/leases.js','utf8')
const cut=(start,end)=>{
 const a=source.indexOf(start),b=source.indexOf(end,a)
 if(a<0||b<a)throw Error('Check the current lease implementation')
 return source.slice(a,b)
}
const helpers=cut('export function normalize','export const covered')+'\nexport '+cut('function collision(','async function allocate(')
const demo={
 name:'relay-browser-demo', enforce:'pre',
 resolveId(id){if(id==='virtual:sample')return '\0'+id},
 load(id){
  if(id==='\0virtual:sample')return 'const fail=(code,msg)=>{throw Error(msg)};'+helpers+
   '\nexport const ruleset='+JSON.stringify(template(10001))+';export const sample='+JSON.stringify(data)
 },
 transform(code,id){
  if(!/\/src\/(main|ActivityLog|Verification|Billing)\.jsx$/.test(id))return
  // Fail the build when an upstream UI change needs integration.
  code=code.replaceAll('\r\n','\n')
  function swap(from,to){
   if(!code.includes(from))throw Error('Missing UI hook in '+id+': '+from)
   code=code.replaceAll(from,to)
  }
  function block(a,b,value){
   const start=code.indexOf(a),end=code.indexOf(b,start)
   if(start<0||end<start)throw Error('Missing block '+a)
   code=code.slice(0,start)+value+code.slice(end)
  }
  if(id.endsWith('ActivityLog.jsx'))swap('await fetch(', 'await demoFetch(')
  if(id.endsWith('main.jsx')){
   swap('await fetch(', 'await demoFetch(')
   swap('localStorage.repo','prefs.repo')
   swap('decodeURIComponent(location.hash.slice(1))','currentPage()')
   swap('if (user.demo || (user.practice', 'if (user.demo && isReviewer()) return <Button onClick={()=>switchRole(false)}>Return to dashboard</Button>\n  if (user.demo || (user.practice')
   swap("onClick={() => popup('Connect GitHub')}>\n              <span>", "onClick={() => popup('Demo workspace')}>\n              <span>")
   swap('Connect GitHub <ArrowRight size={14} />','Tour &amp; reset <ArrowRight size={14} />')
   swap("case 'Account':",`case 'Demo workspace':
     return <><p>Relay coordinates coding agents working in the same GitHub project. This demo runs in this tab with fictional pull requests, simulated reviews and no account or payments.</p>
      <h3>Try the token rotation conflict</h3>
      <p>Compare #247 with #244. Choose a lead, link their files and pause the other agent. Watch it acknowledge the pause. Then try reserving a busy file with “Wait in line”.</p>
      <Button primary onClick={()=>go('Conflicts')}><Waypoints/>Compare conflicts</Button>
      <Button onClick={()=>go('Quick start')}>Quick start</Button>
      <Button onClick={()=>popup('Reset workspace')}>Reset demo</Button></>
     case 'Reset workspace':
      return <><p>Restore the original demo data in this tab? This clears your demo changes in both repositories.</p><Button primary onClick={resetDemo}>Reset demo</Button></>
     case 'Account':`)
   swap('<b>{user.login}</b>','<b>{user.login}</b><Button onClick={()=>popup("Demo workspace")}>Demo workspace</Button>')
   swap('This local demo uses sample activity. Connect your GitHub App to verify live pull requests.','This demo uses fictional repositories. All changes stay in this tab.')
   swap("user.demo ? 'Connect GitHub' : 'Repositories'","'Repositories'")
   swap("popup('Connect GitHub')}>Connect GitHub","popup('Connect GitHub')}>About GitHub access")
   block("case 'Connect GitHub':","case 'System status':",`case 'Connect GitHub':
      return <><p>The hosted product uses a GitHub App to read pull requests and publish checks. This public demo uses sample repositories and cannot access your account.</p><Button onClick={()=>popup('Repositories')}>Manage repositories</Button><Button onClick={()=>go('Quick start')}>Read quick start</Button></>
    `)
   swap('Local demo · Sample PRs and verification results. Lease requests run against an in-memory database.', 'Public demo · Sample pull requests, simulated checks and reservations isolated to this tab.')
   swap("'System online'","'Demo online'")
   swap("page === 'Pull requests' && !user.demo","page === 'Pull requests'")
   swap('!user.demo && !user.practice &&','!user.practice &&')
   swap('!user.demo && repo.verifier','repo.verifier')
   swap('!user.demo && (','!user.practice && (')
   swap("download href={url + '/ruleset'}",'href={rulesFile} download="relay-demo-ruleset.json"')
   swap('          Live\n','          Demo\n')
   swap('Open GitHub rulesets','View sample ruleset')
   swap('A failed Relay check only stops a merge', 'Demo rules only. A failed Relay check only stops a merge')
   swap('return () => clearInterval(timer)',"window.addEventListener('relay-sync',refresh);return () => {clearInterval(timer);window.removeEventListener('relay-sync',refresh)}")
   swap('Open on GitHub','Inspect sample change')
   swap('Set RELAY_TOKEN to this key and RELAY_URL to {location.origin} in the agent’s environment.','This simulated key only illustrates the setup flow. It cannot access any service.')
   swap('Use a unique name for each worker. Relay will generate a repository-specific access key.', 'Use a unique demo name. Relay will generate a sample key with no real access.')
   swap('Update\n            RELAY_TOKEN on the agent’s computer and restart the adapter.', 'This demo never issues live credentials.')
   swap('1. Connect a repository','1. Choose a demo repository')
   swap('Install the GitHub App, sign in as a repository administrator and select the repository to\n        review. Start with a test repository where all contributors use leases.', 'Start with acme / storefront. Under Conflicts, compare #247 and #244. Both rotate the same token. Pick one proposal to continue and link their files to prevent a repeat. All actions are simulated in this tab.')
   swap('{gh}Connect GitHub','{gh}Choose repository')
   swap('Add one agent for each independent worker. Store its key as RELAY_TOKEN in your agent’s secret\n        settings. Keep keys out of prompts and commits.', 'Add a sample worker and choose a key lifetime. Keys here are fictional. Never enter real credentials or private data.')
   swap('Enable the merge queue with one PR per group where available. See the project README for setup\n        and limitations.', 'In this demo, try Check active rules in Settings. No real GitHub settings change.')
   swap('href="/login-lab.html"', 'href="/lab.html#demo"')
   swap('Try a login conflict','Try a checkout conflict')
   swap('Test two working proposals together in a practice app. Your repository stays untouched.', 'Apply a coupon twice, compare fixes or run the evaluation lab on 50 sample pairs.')
   swap('<h2>GitHub connection</h2>',`<h2>GitHub connection</h2>
       {repo.team_reviews && <Button onClick={()=>switchRole(true)}>Open reviewer inbox</Button>}`)
   swap('className="stack narrow">\n      {!user.practice && (','className="stack narrow">\n      <p className="review-proof">Demo workspace · GitHub, AI reviews and billing are simulated. No data leaves this tab.</p>\n      {!user.practice && (')
   swap('Review on GitHub','Review sample change')
  }
  if(id.endsWith('Verification.jsx')){
   swap('localStorage.repo','prefs.repo')
   swap('!user.demo','user.demo')
   swap('Inspect changes on GitHub','Inspect sample changes')
   swap('receives reserved patches, PR descriptions,\n                  titles and issue text to check requirements and compare behavior. Select only if your\n                  team permits this.','uses simulated verdicts here. No code is sent to a provider.')
   swap('Signed in as {user.login}','Demo · {user.login}')
  }
  if(id.endsWith('Billing.jsx')){
   swap('location.assign(session.url)','location.reload()')
   swap('Review plan on Stripe','Activate demo plan')
   swap('Manage subscription and invoices','Simulate cancellation or renewal')
   swap('Review the price and recurring payment terms on Stripe before subscribing. The GitHub\n                account starting checkout will manage billing.', 'Demo billing only. Try activating a simulated plan. No card, payment or Stripe account is involved.')
  }
  code=code.replaceAll("'https://github.com/' + repo.name +", "'#sample' +")
  return 'import {demoFetch,prefs,currentPage,resetDemo,isReviewer,switchRole,rulesFile} from "/recruiter/workspace.js"\n'+code
 }
}
await build({root,configFile:false,publicDir:false,envFile:false,plugins:[demo,react()],build:{outDir:'tmp/saas-web',assetsDir:'dashboard',sourcemap:false}})
// Include the companion exercise on a clean clone without copying Sites metadata.
await cp('recruiter/static','tmp/saas-web',{recursive:true})
await cp('tmp/saas-web','showcase/dist',{recursive:true})

