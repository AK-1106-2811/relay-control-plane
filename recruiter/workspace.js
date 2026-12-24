// This is the only transport in the public build. No HTTP calls, shared
// storage, user accounts or real tokens. Each tab starts with server/demo.js.
import {sample,normalize,collision,ruleset} from 'virtual:sample'
const key='relay-demo-v2'
const uuid=()=>crypto.randomUUID()
const now=(minutes=0)=>new Date(Date.now()+60000*minutes).toISOString()
const must=(ok,message)=>{if(!ok)throw Error(message)}
const repos=[{name:sample.repo.name,id:'demo'},{name:'acme / inventory',id:'stock'}]
export const rulesFile=URL.createObjectURL(new Blob([JSON.stringify(ruleset,null,2)],{type:'application/json'}))
function fresh(id){
 const d=structuredClone(sample)
 const shift=Date.now()-Date.parse(d.repo.created)
 for(const row of [d.repo,...d.leases,...d.pulls,...d.agents,...d.events]){
  for(const field of ['created','updated','expires','seen','synced','at'])if(row[field])row[field]=new Date(Date.parse(row[field])+shift).toISOString()
 }
 Object.assign(d.repo,{...repos.find(r=>r.id===id),verifier:'core',installation:id==='demo'?101:102})
 d.usage.days=[{calls:0}]
 d.plan={active:false,live:false,status:'free',limit:1000,calls:0}
 d.due=Date.now()+12000
 d.events.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||b.id-a.id)
 for(const p of d.pulls){
  Object.assign(p.detail,{engine:'core',digest:uuid(),author:p.num===245?'alex':'agent',independent:false})
  if(p.status==='Verified')p.detail.decision={actor:'Maya Chen',note:p.detail.reason}
 }
 if(id==='stock'){
  d.events=[];d.leases=[];d.pulls=[];d.agents=d.agents.slice(0,2);d.series=[]
  for(const a of d.agents)a.id=uuid()
  log(d,'setup','Inventory connected. Reserve a file to start the first task.')
 }
 return d
}
let state
try{state=JSON.parse(sessionStorage.getItem(key))}catch{}
if(!state?.workspaces) state={workspaces:{demo:fresh('demo')},repo:'demo',reviewer:false}
function save(){try{sessionStorage.setItem(key,JSON.stringify(state))}catch{}}
save()
export const prefs={get repo(){return state.repo},set repo(id){state.repo=id;save()}}
export const currentPage=()=>{try{return decodeURIComponent(location.hash.slice(1))}catch{return 'Overview'}}
export function resetDemo(){try{sessionStorage.removeItem(key)}catch{} location.replace(location.pathname+'?reset=1')}
if(location.search==='?reset=1')history.replaceState(null,'',location.pathname)
export function isReviewer(){return state.reviewer&&state.workspaces[state.repo]?.repo.team_reviews}
export function switchRole(flag){state.reviewer=flag;save();location.reload()}
function me(){
 const reviewer=isReviewer()
 const spaces=Object.values(state.workspaces).filter(d=>!reviewer||d.repo.team_reviews)
 return {login:reviewer?'Sam Patel':'Alex Morgan',userId:reviewer?'sam':'alex',demo:true,
  repos:reviewer?spaces.map(d=>d.repo):repos,connected:spaces.map(d=>d.repo.id),practiceAvailable:true,
  billing:reviewer?null:{limit:1000,live:false,accounts:spaces.filter(d=>d.plan.active).map(({repo,plan})=>({id:repo.id,repo:repo.id,installation:repo.installation,state:plan.ending?'ending':'active'}))},
  provider:{id:'sample',name:'Demo model',origin:'Relay Sandbox'}}
}
function log(d,kind,message){
 const id=1+Math.max(0,...d.events.map(e=>+e.id))
 d.events.unshift({id,at:now(),kind,message,repo:d.repo.id})
}
function deadline(a,minutes){
 const until=now(minutes)
 return a.key_expires&&a.key_expires<until?a.key_expires:until
}
function allocate(d,w){
 const a=d.agents.find(a=>a.id===w.agent)
 const lease={...w,branch:'relay/'+w.issue+'-'+w.id.slice(0,12),created:now(),expires:deadline(a,w.ttl)}
 a.seen=now();d.leases.unshift(lease)
 log(d,'lease',a.name+' reserved '+w.paths.join(', ')+' for #'+w.issue)
 return {lease}
}
function tick(d){
 const time=now()
 for(const a of d.agents)a.expired=!!a.key_expires&&a.key_expires<=time
 for(const field of ['leases','waiting'])d[field]=d[field].filter(t=>t.expires>time&&d.agents.some(a=>a.id===t.agent&&!a.revoked&&!a.expired))
 for(const h of d.holds){
  const l=d.leases.find(l=>l.branch===h.branch)
  if(l&&!Object.keys(h.receipts).length&&Date.now()-Date.parse(h.created)>1500){
   h.receipts[l.agent]={at:now(),name:l.name};log(d,'pause',l.name+' acknowledged STOP for #'+h.num)
  }
 }
 if(!d.repo.paused){
  const waiting=[]
  for(const w of d.waiting){
   if(d.holds.some(h=>h.issue===w.issue)||collision([...d.leases,...waiting],d.rules,w.issue,w.paths))waiting.push(w)
   else {allocate(d,w);log(d,'handoff',w.name+' received the reservation for #'+w.issue)}
  }
  d.waiting=waiting
 }
 if(d.due&&Date.now()>=d.due){recheck(d);delete d.due}
}
function recheck(d,force=false){
 const model=d.repo.verifier==='model'
 const eligible=model&&d.plan.active&&d.usage.limit>d.usage.calls&&d.plan.calls<d.plan.limit
 for(const p of d.pulls){
  const t=p.detail,h=d.holds.find(h=>h.num===p.num)
  const before=p.status
  if(!force&&before!=='Verifying')continue
  t.engine=d.repo.verifier;t.independent=d.repo.independent_review;t.signable=false
  if(h){p.status='Blocked';t.reason=h.reason}
  else if(t.request){p.status='Changes requested';t.reason='The reviewer requested a correction on this revision.'}
  else if(t.conflicts.length){p.status='Overlap';t.reason=t.conflicts[0].evidence}
  else if(model&&!eligible){p.status='Needs review';t.reason='Simulated AI review is on hold. Check the demo plan and request limit in Settings.'}
  else if(t.decision||(model&&!t.independent)){p.status='Verified';t.reason=t.decision?.note||'Sample assessment passed the issue and comparison checks.'}
  else{p.status='Needs review';t.spec='pass';t.signable=true;t.reason='The changed paths match the reservation. Verify the issue requirements, tests and other proposals.'}
  if(before!==p.status){p.updated=now();log(d,'review','#'+p.num+' · '+p.status)}
 }
 if(eligible){d.usage.calls++;d.usage.days[0].calls++;d.plan.calls++}
}
function invalidate(d){
 for(const p of d.pulls){delete p.detail.decision;p.detail.digest=uuid()}
 recheck(d,true)
}
function reserve(d,b,old){
 const a=d.agents.find(x=>x.id===(old||b).agent&&!x.revoked&&!x.expired)
 must(a,'Agent unavailable or key expired.')
 must(!d.repo.paused,'Lease requests are paused.')
 const {issue,paths}=old||b
 must(Number.isInteger(issue)&&issue>0&&issue<=2147483647,'Use a positive issue number.')
 must(paths.length&&paths.length<=80&&paths.every(p=>p.length<=400),'Provide 1 to 80 paths, up to 400 characters each.')
 must(Number.isInteger(b.ttl)&&b.ttl>=5&&b.ttl<=1440,'Use 5 to 1440 minutes.')
 const normalized=[...new Set(paths.map(normalize))].sort()
 const hold=d.holds.find(h=>h.issue===issue)
 must(!hold,hold?.reason)
 const w={id:uuid(),agent:a.id,name:a.name,paths:normalized,issue,ttl:b.ttl,expires:deadline(a,120)}
 const hit=collision(old?d.leases:[...d.leases,...d.waiting],d.rules,issue,normalized,old?.id)
 if(hit){
  log(d,'collision',hit.error)
  if(!b.wait)throw Object.assign(Error(hit.error),{conflict:hit.conflict})
  const prior=d.waiting.find(x=>x.agent===w.agent&&x.issue===issue&&x.paths.join()===w.paths.join())
  if(prior)return {waiting:prior}
  d.waiting.push(w);log(d,'queue',w.name+' joined the waiting list for #'+issue);return {waiting:w}
 }
 if(old){
  old.expires=deadline(a,b.ttl)>old.expires?deadline(a,b.ttl):old.expires
  log(d,'renew',old.name+' renewed #'+issue);return {lease:old}
 }
 return allocate(d,w)
}
function activity(d,b,download){
 const through=b.window?.through??Math.max(0,...d.events.map(e=>+e.id))
 const from=b.window?.from??now(-1440*b.days)
 const visible=d.events.filter(e=>+e.id<=through&&e.at>=from&&(!b.kind||b.kind===e.kind)&&e.message.toLowerCase().includes(b.query.trim().toLowerCase()))
 if(download)return visible
 const start=b.before||0
 return {window:{through,from,count:visible.length},kinds:Array.from(new Set(d.events.map(e=>e.kind)),kind=>({kind})),items:visible.slice(start,start+50),next:visible.length>start+50?start+50:null}
}
function handle(d,path,b){
 const [kind,id,op]=path.split('/')
 const {repo}=d
 if(!kind){
  const series=d.events.map(e=>({kind:e.kind,n:1,hour:Math.floor((Date.now()-Date.parse(e.at))/3600000)})).filter(v=>v.hour>=0&&v.hour<24)
  return {...d,series,reviewOnly:isReviewer(),events:[...d.events].sort((a,b)=>b.id-a.id).slice(0,1)}
 }
 if(kind==='activity')return activity(d,b,id==='export')
 if(kind==='leases'){
  if(!id)return reserve(d,b)
  const list=op==='cancel'?d.waiting:d.leases
  const l=list.find(x=>x.id===id);must(l,'This reservation is no longer active.')
  if(op==='renew')return reserve(d,b,l)
  list.splice(list.indexOf(l),1);log(d,op,l.name+(op==='cancel'?' cancelled the wait for #':' released #')+l.issue)
 }
 else if(kind==='agents'){
  let a=d.agents.find(a=>a.id===id&&!a.revoked)
  if(!id){
   const name=b.name.trim()
   must(/^[\p{L}\p{N} ._-]{1,42}$/u.test(name),'Use letters, numbers, spaces, dots, underscores or dashes.')
   must(!d.agents.some(x=>!x.revoked&&x.name.toLowerCase()===name.toLowerCase()),'Choose a unique agent name.')
   a={name,id:uuid(),key_version:0,seen:now(),revoked:false};d.agents.push(a)
  }
  must(a,'Agent unavailable.')
  if(op==='revoke'){a.revoked=true;log(d,'agent',a.name+' revoked')}
  else{
   must(!id||a.key_version===b.version,'Reopen the latest key settings.')
   a.key_version++;a.key_expires=b.lifetimeHours?now(b.lifetimeHours*60):null;a.expired=false
   for(const l of [...d.leases,...d.waiting])if(l.agent===a.id&&a.key_expires&&l.expires>a.key_expires)l.expires=a.key_expires
   log(d,'agent',a.name+(id?' replaced a key':' joined the repository'))
   return {...a,key:'demo_only_'+uuid()}
  }
 }
 else if(kind==='decisions'){
  const lead=d.pulls.find(p=>p.num===b.keep),p=d.pulls.find(p=>p.num===b.pause)
  must(lead?.sha===b.keepSha&&p?.sha===b.pauseSha&&!d.holds.some(h=>h.num===p.num),'Review changed. Reopen the comparison.')
  const reason='Pause #'+p.num+'. Coordinate with #'+lead.num+' before resuming. Preserve unique tests and requirements from #'+p.issue+'.'
  d.holds.push({num:p.num,pause_id:uuid(),pause_sha:p.sha,branch:p.branch,issue:p.issue,reason,keep:lead.num,created:now(),receipts:{}})
  if(b.pair){
   const [first_path,second_path]=b.pair.sort()
   if(!d.rules.some(r=>r.first_path===first_path&&r.second_path===second_path))d.rules.push({id:uuid(),first_path,second_path,origin:'#'+lead.num+' and #'+p.num})
  }
  p.status='Blocked';p.detail.reason=reason;log(d,'handoff','Alex Morgan paused #'+p.num+' in favor of #'+lead.num+(b.pair?' and linked two paths':''))
 }
 else if(kind==='resume'){
  d.holds=d.holds.filter(h=>h.pause_id!==b.pauseId)
  log(d,'resume','Resumed #'+id);recheck(d,true)
 }
 else if(kind==='rules'){d.rules=d.rules.filter(r=>r.id!==id);log(d,'rule','File link removed')}
 else if(kind==='settings'){Object.assign(repo,{ttl:b.ttl,paused:b.paused});log(d,'policy','Lease policy updated')}
 else if(kind==='team'){Object.assign(repo,{team_reviews:b.enabled,independent_review:b.independent});log(d,'policy','Team access changed');invalidate(d)}
 else if(kind==='verifier'){Object.assign(repo,{verifier:b.verifier,provider_id:b.providerId||null,mixed:b.mixed});log(d,'policy','Updated review method');invalidate(d)}
 else if(kind==='reviews'){
  const p=d.pulls.find(p=>p.num===+id),t=p.detail
  const actor=me()
  if(op==='withdraw'){must(t.request?.id===b.requestId,'Request already changed.');delete t.request}
  else {
   must(t.digest===b.digest&&t.signable&&p.status==='Needs review','Reopen the latest report.')
   must(!(isReviewer()||repo.independent_review)||t.author!==actor.userId,'An independent reviewer is required.')
   const entry={id:uuid(),actor:actor.login,actor_id:actor.userId,note:b.note.trim()}
   t[op==='confirm'?'decision':'request']=entry
  }
  t.digest=uuid();log(d,'review',actor.login+' · '+op+' #'+id);recheck(d,true)
 }
 else if(kind==='sync'){
  for(const p of d.pulls)p.status='Verifying'
  d.due=Date.now()+1000;log(d,'sync','Rechecking open proposals')
  setTimeout(()=>window.dispatchEvent(new Event('relay-sync')),1200)
 }
 else if(kind==='budget'){d.usage.limit=b.limit;repo.model_limit=b.limit;log(d,'policy','Daily limit changed to '+b.limit);recheck(d,true)}
 else if(kind==='checkout'){
  Object.assign(d.plan,{active:true,claimed:true,payer:true,status:'active',until:now(43200)})
  log(d,'billing','Simulated subscription activated');recheck(d,true)
 }
 else if(kind==='portal'){
  if(confirm(d.plan.ending?'Resume the simulated subscription?':'End this simulated subscription at renewal? No real payment is involved.')){
   d.plan.ending=!d.plan.ending;log(d,'billing',d.plan.ending?'Simulated cancellation scheduled':'Simulated renewal restored')
  }
 }
 else if(kind==='billing')log(d,'billing','Demo subscription refreshed')
 else if(kind==='protection')return {rulesAvailable:true,complete:true,pull:true,check:true,strict:true,queue:false}
 else throw Error('This action needs a connected server.')
 return {}
}
export async function demoFetch(url,opts={}){
 try{
  if(url==='/api/me')return Response.json(me())
  const m=url.split('?')[0].match(/^\/api\/(repos|billing)\/(demo|stock)(?:\/(.*))?$/)
  must(m,'Unknown demo action.')
  const [,area,id,path='']=m
  const b=JSON.parse(opts.body||'{}')
  if(path==='connect'){
   const d=state.workspaces[id]??=fresh(id)
   handle(d,'verifier',b);save();return Response.json({})
  }
  const d=state.workspaces[id]
  tick(d)
  const result=handle(d,area==='billing'?'portal':path,b)
  tick(d);save()
  return Response.json(result)
 }catch(e){save();return Response.json({error:e.message,conflict:e.conflict},{status:409})}
}

// Sample links stay in the workspace. Show the proposed changes in a native
// dialog so a reviewer can inspect the evidence before recording a decision.
const changes={
 248:'- expireSession(cart)\n+ await refreshSession(cart.id)\n+ restoreCart(cart.items)',
 247:'- return token\n+ return rotateRefreshToken(session.id)',
 246:'- image.src = product.image\n+ image.loading = "lazy"\n+ image.src = product.thumbnail',
 245:'+ <OrderSummary order={order} />\n+ <DeliveryEstimate date={arrival} />',
 244:'- await renew(session)\n+ await renew(session)\n+ return rotateRefreshToken(session.id)',
 243:'+ <h2>Your cart is empty</h2>\n+ <a href="/products">Continue shopping</a>'
}
document.addEventListener('click',event=>{
 const link=event.target.closest('a[href^="#sample"]')
 if(!link)return
 event.preventDefault()
 const d=state.workspaces[state.repo]
 const num=Number(link.href.match(/\/(?:pull|issues)\/(\d+)/)?.[1])
 const p=d.pulls.find(p=>p.num===num||p.issue===num)
 const modal=document.createElement('dialog')
 const box=document.createElement('div');box.className='dialogbody stack'
 const heading=document.createElement('h2'),copy=document.createElement('p'),code=document.createElement('pre'),close=document.createElement('button')
 heading.textContent=p?'#'+p.num+' · '+p.title:'Sample branch protection'
 copy.textContent=p?'Sample change · '+p.detail.files[0]+' · Issue #'+p.issue:'The simulated main branch requires a pull request, an up-to-date branch and Relay verification.'
 code.textContent=p?changes[p.num]:JSON.stringify(ruleset,null,2)
 code.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px'
 close.className='btn';close.textContent='Back to Relay';close.onclick=()=>modal.close()
 box.append(heading,copy,code,close);modal.append(box);document.body.append(modal)
 modal.onclose=()=>modal.remove();modal.showModal()
})

