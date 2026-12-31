import {scenarios,run,groups} from './cases.js'
const $=s=>document.querySelector(s), main=$('main'), modal=$('dialog')
const I=(id,size=18)=>`<svg class="ico" width="${size}" height="${size}" aria-hidden="true"><use href="icons.svg#${id}"/></svg>`
const btn=(id,txt,icon='',style='')=>`<button type="button" data-action="${id}" class="${style}">${icon?I(icon):''}${txt}</button>`
const tag=(txt,kind='',icon='')=>`<span class="pill ${kind}">${icon?I(icon,15):''}${txt}</span>`
const logo=i=>`<img width="25" height="25" alt="" src="${i?'claude-color':'openai'}.svg">`
const agent=['Codex','Claude Code']
let current=0,s,stage,keep,events,link,receipt,wait,approved,edit,mode='local',result,filter='all',size=25,focusBack
function reset(index=0){
 current=index;s=scenarios[index];stage=0;keep=0;link=!s.shared;receipt=false;wait='';approved=false;edit=false
 events=['Codex opened #247 for issue #81.','Claude Code opened #248 for issue #82.',s.summ]
}
reset()
$('.help').insertAdjacentHTML('afterbegin',I('CircleHelp'))
function page(){return ['lab','engineering'].includes(location.hash.slice(1))?location.hash.slice(1):'demo'}
function render(){
 document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+page()?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'))
 main.innerHTML=page()==='demo'?demo():page()==='lab'?lab():engineering()
}
function open(title,body){
 if(!modal.open) focusBack=document.activeElement?.dataset?.action
 modal.innerHTML=`<div class="dialogHead"><h2 id="dialogTitle">${title}</h2><button aria-label="Close" data-action="close">${I('X',22)}</button></div><div class="dialogBody">${body}</div>`
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
let timer
function notify(str){clearTimeout(timer);$('#notice').textContent=str;timer=setTimeout(()=>$('#notice').textContent='',3400)}
const lead=(title,desc)=>`<div class="intro"><div><h1>${title}</h1><p>${desc}</p></div></div>`
function proposal(i){
 const paused=stage&&!s.shared&&keep!==i,done=stage&&!paused
 return `<button data-action="pr${i}" class="proposal ${paused?'paused':''}"><span class="row">${logo(i)}<b>${agent[i]}</b><span class="pr">${I('GitPullRequest',15)} #${247+i}</span></span>
 <span class="file">${I('FileCode2',16)}${s.files[i]}${stage?tag(paused?(receipt?'STOP received':'Paused'):'Kept',paused?'':'good'):''}</span>
 <code><strong>+</strong> ${s.lines[i]}</code></button>`
}
function flow(){
 const paths=['M0 25 H16 C58 25 21 50 50 50','M0 75 H16 C58 75 21 50 50 50','M50 50 H100']
 return `<div class="flow ${stage?'success':''}"><svg class="tracks" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths.map((p,i)=>`<g class="${stage&&i<2&&i!==keep&&!s.shared?'off':'on'}"><path d="${p}"/><path class="pulse" d="${p}"/></g>`).join('')}</svg><span class="join">${I(stage?'Check':current===1?'Eye':'TriangleAlert',27)}</span>${tag(stage?'Resolved':s.label,stage?'good':'warn')}</div>`
}
function ticket(){
 const total=12-s.discount+(s.shared?3:stage?0:-s.discount)
 return `<div class="paper"><div class="ticket"><div class="receiptTitle">${I('ShoppingBag',20)} Order summary</div>
 <div class="line">Subtotal <span>$12.00</span></div>
 ${agent.map((a,i)=>`<div class="line ${stage&&!s.shared&&keep!==i?'removed':''}">${s.shared&&i?'Shipping':'Coupon'} <span>${s.shared&&i?'+$3.00':'−$'+s.discount+'.00'}</span></div>`).join('')}
 <div class="line total">Total <b class="${stage||s.shared?'green':'red'}">$${total}.00</b></div>
 <div class="expected">Expected <strong>$${12-s.discount+(s.shared?3:0)}.00</strong></div><div class="barcode"></div></div></div>`
}
function demo(){
 const title=stage?(s.shared?'Both edits preserved':'The coupon applies once'):s.problem
 const desc=!stage?s.desc:s.shared?'The total is correct. Test what happens when a reviewer or the code changes.':agent[keep]+' keeps the work. '+agent[1-keep]+(receipt?' acknowledged STOP.':' has a pending STOP instruction.')
 return `<div class="intro"><div><h1>${s.title} <em>${s.accent}</em></h1><p>${s.intro}</p></div>
 <label class="picker">${I('Layers')}<select aria-label="Choose scenario" id="scenario">${scenarios.map((item,i)=>`<option value="${i}" ${current===i?'selected':''}>${item.name}</option>`).join('')}</select>${I('ChevronDown',16)}</label></div>
 <section class="board" aria-label="Interactive pull request comparison">
 <div class="bar"><div class="row"><svg width="21" height="21" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .8a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.56v-2.2c-3.2.69-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.25.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.16 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.09 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.2c0 .31.21.67.79.56A11.5 11.5 0 0 0 12 .8"/></svg><span>acme <span class="slash">/</span> <b>storefront</b></span>${tag('main','','GitBranch')}</div>
 <div class="row">${btn('history','Activity','History','quiet')}<span class="divider"></span>${btn('reset','Reset','RotateCcw','quiet')}</div></div>
 <div class="canvas"><div class="nodes">${proposal(0)}${proposal(1)}</div>${flow()}${ticket()}</div>
 <div class="decision"><div><h2>${title}</h2><p>${desc}</p></div>${btn(stage?'next':'review',stage?(s.shared?'Test approval':'Test handoff'):s.shared?'Review edits':'Resolve conflict',stage?'Play':'GitPullRequest','primary')}</div>
 </section>
 <div class="under"><span>${I('FlaskConical',16)} Interactive simulation <span class="dot">·</span> No GitHub changes</span>${btn('tour','How it works','BookOpen','quiet')}</div>`
}
function review(){
 open(s.shared?'Review independent edits':'Which change should stay?',`<p>${s.summ}</p>
 ${agent.map((a,i)=>`<label class="choice">${s.shared?'':`<input type="radio" name="keep" value="${i}" ${keep===i?'checked':''}>`}${logo(i)}<div><b>${s.shared?'':'Keep '}${a} · #${247+i}</b><small>${s.files[i]} &nbsp; + ${s.lines[i]}</small></div></label>`).join('')}
 ${s.shared?`<label class="check"><input id="exception" type="checkbox">I checked that these edits are independent. Allow this pair in the simulation.</label>`:`<label class="check"><input id="link" type="checkbox" ${link?'checked':''}>Link these two files so the next agent must wait while one is reserved.</label><p>The other agent gets a STOP instruction. This preview excludes its change from the total. In GitHub, a maintainer still needs to close or revise that pull request.</p>`}
 <div class="actions">${btn('apply',s.shared?'Try proposed exception':'Keep selection and pause other','Check','primary')}</div>`)
 if(s.shared){let b=$('[data-action=apply]');b.disabled=true;$('#exception').onchange=e=>b.disabled=!e.target.checked}
}
function next(){
 if(s.shared){
 open('Test independent review',`<p>Try a proposed exception with RELAY’s existing review rules. Alex wrote the patch. Only another reviewer can confirm it.</p>
 <div class="box"><b>${edit?'Revised patch':'Original patch'}</b>${tag(approved?'Confirmed':'Needs review',approved?'good':'warn')}</div>
 ${approved?'<p>Sam approved this exact version. Changing the code invalidates that approval.</p>'+btn('change','Change patch','SquareCode'):btn('self','Approve as Alex','Users')+' '+btn('approve','Approve as Sam','Check','primary')}
 <div class="actions">${btn('history','Activity','History')}${btn('other','Next scenario','Layers')}</div>`)
 return}
 const released=wait.includes('handed off')
 open('Test the handoff',`<p>${released?agent[keep]+' released '+s.files[keep]+'. '+agent[1-keep]+' now holds '+s.files[1-keep]+' for issue #83.':agent[keep]+' holds '+s.files[keep]+'. What happens when '+agent[1-keep]+' checks in and starts a different issue?'}</p>
 <div class="box"><b>${agent[1-keep]}</b>${tag(receipt?'STOP acknowledged':'STOP pending',receipt?'good':'warn')}</div>
 ${!receipt?btn('ack','Simulate agent check-in','Bot','primary'):`<p>The agent received STOP. An acknowledgement alone cannot prove it stopped editing.</p>
 <label class="check"><input type="checkbox" id="rule" ${link?'checked':''}>Link ${s.files[0]} and ${s.files[1]}</label>
 ${released?'':btn('claim','Request '+s.files[1-keep]+' for #83','LockKeyhole','primary')}`}
 ${wait?`<div class="box"><b>${wait}</b><p>${wait==='WAIT'?'The files are linked. Repeating the request keeps the same place in line.':wait==='WORK'?'With the rule off, a new issue can reserve the other file.':'The waiting agent can now work on #83.'}</p>${wait==='WAIT'?btn('release','Release first file','Check'):''}</div>`:''}
 <div class="actions">${btn('history','Activity','History')}${btn('other','Next scenario','Layers')}</div>`)
 if($('#rule'))$('#rule').onchange=e=>{link=e.target.checked;wait='';events.push('Restarted the reservation trial with the link '+(link?'on.':'off.'));next()}
}
function metrics(items){return '<div class="metrics">'+items.map(([key,val])=>`<div><span>${key}</span><strong>${val}</strong></div>`).join('')+'</div>'}
function lab(){
 const list=result?.tests.map((t,i)=>({...t,i})).filter(t=>filter==='all'||(filter==='errors'?!t.correct:t.group===+filter))
 return lead('Evaluation <em>lab</em>','Run two screening methods on 50 synthetic pull request pairs. Inspect every warning and miss.')+`
 <section class="panel">
 <div class="bar"><h2>Conflict detection</h2>${tag('Browser test','violet','FlaskConical')}</div>
 <div class="content"><div class="controls"><label>Screening method<select id="mode"><option value="local">Paths + identical edits</option><option value="path" ${mode==='path'?'selected':''}>Paths only</option></select></label>${btn('run','Run 50 cases','Play','primary')}</div>
 <p>Ten variations each of five hand-built patterns. Each file has one added line. The first method mirrors RELAY’s checks for these inputs. No model runs here. These numbers describe this exercise only.</p>
 ${result?metrics([['Precision',result.precision],['Recall',result.recall],['False alarms',result.fp],['Missed conflicts',result.fn]])+
 `<p>Of ${result.tp+result.fp} warnings, ${result.tp} were correct (precision). The method found ${result.tp} of 30 known conflicts (recall).</p>
 <div class="controls"><h3>Case results · ${list.length}</h3><select id="filter" aria-label="Filter results">${[['all','All cases'],['errors','Mistakes'],...groups.map((a,i)=>[i,a])].map(([v,t])=>`<option value="${v}" ${filter==v?'selected':''}>${t}</option>`).join('')}</select></div>
 <div class="cases">${list.map(t=>`<details><summary><span>#${t.i+1} &nbsp; ${groups[t.group]}</span>${tag(t.correct?'Correct':t.flag?'False alarm':'Missed',t.correct?'good':'warn')}</summary><p>${t.task}</p><code>${t.f} &nbsp;+ ${t.x}<br>${t.g} &nbsp;+ ${t.y}</code><p>Expected ${t.expected?'a conflict':'independent changes'}. The method ${t.flag?'raised a warning':'found no match'}.</p></details>`).join('')}</div>` :''}</div></section>
 <section class="panel"><div class="bar"><h2>Review cost explorer</h2>${tag('Estimate','','SlidersHorizontal')}</div><div class="content">
 <p>Change the number of open pull requests (PRs). Each PR is compared with every other PR in both directions. Edit one PR and see how much can be reused.</p>
 <label for="size">Open PRs <strong id="count">${size}</strong></label><input id="size" type="range" min="2" max="100" value="${size}">
 <div id="calc">${calc()}</div>
 <p>Assumes all PRs are eligible, one batch per target and no other changes. Request counts can stay high even when comparisons fall. Provider costs and latency are unmeasured.</p></div></section>`
}
function calc(){return metrics([['Initial comparisons',size*(size-1)],['After one edit',2*(size-1)],['Reused',Math.round((1-2/size)*100)+'%'],['Requests after edit',size]])}
function engineering(){
 return lead('Inside <em>Relay</em>','A GitHub App coordinates coding agents and keeps the decision to merge with the team.')+
 `<section class="panel"><div class="bar"><h2>How a change moves through Relay</h2></div><div class="content">
 ${[
 ['Bot','Agent runner','A coding agent requests an issue and files over a command line or MCP, a protocol for calling tools. The runner checks the branch and files before editing. It must obey WAIT and STOP.'],
 ['LockKeyhole','Node.js and PostgreSQL','A database transaction gives one agent the reservation. A second request for the same issue, an overlapping folder or a linked file can wait in line.'],
 ['GitPullRequest','GitHub App','GitHub sends a notification. A worker checks the actual changed paths and issue reference. A local overlap blocks confirmation. Eligible reserved changes can also go to an optional AI reviewer.'],
 ['ClipboardCheck','Human review','The React dashboard lets maintainers pause work and link files. A confirmation is tied to the revision, issue, peer changes and policy. Teams can require another reviewer.'],
 ['ShieldCheck','GitHub check','Relay publishes a result. GitHub can enforce it when branch rules require the check. Relay never merges code.']
 ].map(([icon,title,copy])=>`<div class="step">${I(icon,23)}<div><h3>${title}</h3><p>${copy}</p></div></div>`).join('')}</div></section>
 <section class="panel"><div class="bar"><h2>Engineering evidence</h2>${tag('Dec 2026')}</div><div class="content">${metrics([['Local tests passed','72 / 72'],['Competing requests','300'],['Reservation winners','1'],['Test PRs merged','0']])}
 <h3>Local tests</h3><p>Build 6a3b972 passed 72 local tests. A separate Windows database exercise used 20 concurrent callers for 300 overlapping requests. Just one reservation succeeded. Hosted throughput remains unknown.</p>
 <h3>Live GitHub trials</h3><p>Two Codex agents wrote the same Git lesson in different files. Relay flagged the overlap, one agent received STOP and the other passed after the competing PR closed. A separate public sandbox showed a required check block and clear after a simulated review. No test change was merged.</p>
 <h3>Simulations and limits</h3><p>A simulated review of 25 PRs reused 552 of 600 comparisons after one edit. It still made 25 mock model calls. Live model accuracy, billing and independent team use have yet to be demonstrated.</p>
 <p>This public showcase runs entirely in your browser. The example agents, branches and orders are fictional. The shared-file exception is a design experiment.</p>
 <a href="#lab">Open the evaluation lab</a></div></section>`
}
function act(action){
 if(action==='close'){modal.close();return}
 if(action==='help'||action==='tour')return open('About Relay',`<p>Relay helps teams coordinate coding agents working on the same GitHub repository. Two pull requests can merge cleanly and still apply a coupon twice.</p><h3>Try the playground</h3><ol><li>Open either agent’s proposed change. Compare it with the order total.</li><li>Resolve the conflict and decide whether to link the files.</li><li>Test the handoff to see when the next agent can start.</li></ol><p>Switch scenarios to try a missed duplicate or an unnecessary warning. Everything resets on reload. No sign-in, private code or real agent connections.</p><div class="actions"><a href="#engineering">Engineering</a>${btn('demo','Try the playground','Play','primary')}</div>`)
 if(action==='history')return open('Activity log','<p>Simulated events for this scenario, oldest first.</p><ol>'+events.map(e=>'<li>'+e+'</li>').join('')+'</ol>')
 if(action.startsWith('pr')){
 const i=+action[2]
 return open(agent[i]+' · #'+(247+i),`<p>Issue #${81+i} · ${s.shared?(i?'Add shipping':'Set coupon value'):(i?'Apply the discount at checkout':'Update the cart total')}</p><div class="box"><b>${s.files[i]}</b><code>+ ${s.lines[i]}</code></div><p>${s.summ}</p>${btn(stage?'next':'review',stage?'Test next step':'Compare changes','GitPullRequest','primary')}`)
 }
 if(action==='review')return review()
 if(action==='next')return next()
 if(action==='self'){events.push('Self-approval refused.');return open('Approval refused','<p>The author cannot approve their own change under independent review.</p>'+btn('next','Return to review','Users'))}
 if(['approve','change','ack','claim','release'].includes(action)){
 if(action==='approve'){approved=true;events.push('Sam confirmed the current version.')}
 if(action==='change'){approved=false;edit=true;events.push('Code changed. Prior approval invalidated.')}
 if(action==='ack'){receipt=true;events.push(agent[1-keep]+' acknowledged STOP.')}
 if(action==='claim'){wait=link?'WAIT':'WORK';events.push('Issue #83 received '+wait+'.')}
 if(action==='release'){wait='WORK · handed off';events.push('File released. Issue #83 received WORK.')}
 render();return next()
 }
 if(action==='apply'){
 if(!s.shared){
 keep=+$('input[name=keep]:checked').value;link=$('#link').checked
 events.push(agent[keep]+' selected. '+agent[1-keep]+' paused. File link '+(link?'enabled.':'off.'))
 }else {if(!$('#exception').checked)return;events.push('Proposed exception tried for these revisions only.')}
 stage=1
 }
 if(action==='other')reset((current+1)%scenarios.length)
 if(action==='reset'){reset(current);notify('Scenario reset')}
 if(action==='demo')location.hash='demo'
 if(action==='run'){result=run(mode);filter='all';notify('50 cases completed')}
 if(modal.open)modal.close()
 render()
 if(action==='apply'){$('[data-action=next]').focus();notify(s.shared?'Both edits kept in the preview':'Preview updated · $'+(12-s.discount)+'.00')}
 if(action==='other')window.scrollTo(0,0)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]')
 if(b)act(b.dataset.action)
 if(e.target.closest('dialog a'))modal.close()
 if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}
})
main.onchange=e=>{
 const {id,value}=e.target
 if(id==='scenario')reset(+value)
 else if(id==='mode'){mode=value;result=null}
 else if(id==='filter')filter=value
 else return
 render();$('#'+id)?.focus({preventScroll:true})
}
main.oninput=e=>{if(e.target.id==='size'){size=+e.target.value;$('#count').textContent=size;$('#calc').innerHTML=calc()}}
window.onhashchange=()=>{modal.close();render();window.scrollTo(0,0)}
render()
