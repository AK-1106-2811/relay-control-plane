
const data={"base":{"offers":"password + code","accepts":["email link","password + code"]},"versions":[{"offers":"email link","accepts":["email link","password + code"]},{"offers":"password + code","accepts":["password + code"]},{"offers":"email link","accepts":["password + code"]}],"reviews":{"a":[{"number":101,"status":"Verified","action":"WAIT_FOR_MERGE","check":"success"}],"b":[{"number":102,"status":"Verified","action":"WAIT_FOR_MERGE","check":"success"}],"both":[{"number":101,"status":"Overlap","action":"COORDINATE","check":"failure"},{"number":102,"status":"Overlap","action":"COORDINATE","check":"failure"}],"pauseA":[{"number":101,"status":"Overlap","action":"COORDINATE","check":"failure"},{"number":102,"status":"Blocked","action":"STOP","check":"failure"}],"withdrawA":[{"number":101,"status":"Verified","action":"WAIT_FOR_MERGE","check":"success"}],"pauseB":[{"number":101,"status":"Blocked","action":"STOP","check":"failure"},{"number":102,"status":"Overlap","action":"COORDINATE","check":"failure"}],"withdrawB":[{"number":102,"status":"Verified","action":"WAIT_FOR_MERGE","check":"success"}]},"tree":"56878dabe5"};
const paths={
check:'M5 12l4 4L19 6',cross:'M6 6l12 12M6 18L18 6',
mail:'M3 5h18v14H3z M3 6l9 7 9-7',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
window:'M3 4h18v16H3zM3 9h18M6 6.5h.5M9 6.5h.5',
server:'M3 4h18v6H3zM3 14h18v6H3zM6 7h1M6 17h1',
merge:'M6 3v14a3 3 0 1 0 .1 0 M18 3v4a6 6 0 0 1-6 6H6',
arrow:'M4 12h16m-6-6 6 6-6 6',pause:'M8 5v14M16 5v14',
alert:'M12 3 2 21h20zM12 10v4m0 3v.2'}
function icon(name,size=19){return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[name]+'"/></svg>'}
const $=q=>document.querySelector(q)
const steps=[['Email link','Atlas · Screen'],['Stricter policy','Birch · Server'],['Both changes','Combined preview'],['Resolve','Choose a policy']]
let step=0,keep='',closed=false,tried=false
$('nav').innerHTML=steps.map(([title,small],i)=>'<button data-step="'+i+'"><b>'+(i+1)+'</b><span>'+title+'<small>'+small+'</small></span></button>').join('')
function badge(ok,text){return '<div class="badge '+(ok?'good':'bad')+'">'+icon(ok?'check':'cross',16)+text+'</div>'}
function flowRow(i,title,value,pass=null){
 return '<div class="row"><div class="symbol '+(pass===null?'':pass?'good':'bad')+'">'+icon(i,21)+'</div><div><span>'+title+'</span><strong>'+value+'</strong></div></div>'
}
const capital=s=>s[0].toUpperCase()+s.slice(1)
function go(i){
 step=i;keep='';closed=false;tried=false;render()
 if(innerWidth<681)$('nav').scrollIntoView({block:'start'})
}
function render(){
 document.querySelectorAll('nav button').forEach((b,i)=>b.setAttribute('aria-pressed',step===i))
 const choosing=step===3&&!keep,paused=!!keep&&!closed
 const version=closed?(keep==='A'?0:1):Math.min(step,2)
 const key=keep?(closed?'withdraw':'pause')+keep:['a','b','both'][version]
 const checks=data.reviews[key], accepted=checks.every(c=>c.status==='Verified')
 const v=data.versions[version], link=v.offers==='email link',ok=v.accepts.includes(v.offers)
 const choice=keep==='A'?'email links':'password + code', other=keep==='A'?'Birch':'Atlas',withdrawn=keep==='A'?'B':'A'
 const color=ok?'good':'bad'
 let title=['Atlas changes the screen','Birch changes the server','The screen and server disagree'][version]
 let intro=['The original server accepts two methods. Atlas replaces the password form with a single email link.','The original screen already supports a password and a code. Birch turns off email links on the server.','Atlas and Birch edited different files. Git combined them cleanly, but the only button Maya can use now sends a rejected method.'][version]
 let why=['The server still accepts the email link.','The original screen can supply both required steps.','Both agents must coordinate. Choose a login policy before merging either proposal.'][version]
 let verdict=accepted?'Relay verified this proposal':'Relay flagged both proposals'
 if(choosing){title='Which rule should win?';intro='Pick one requirement to keep. The other proposal needs to change or close. Relay leaves that decision to you.';why='Pausing tells an agent to stop. The incompatible code remains in the open proposals.';verdict='Two incompatible requirements'}
 if(paused){title=other+' is paused';intro='You chose '+choice+'. Relay tells '+other+' to stop, but both proposals are still open. The combined preview still fails.';verdict='One paused, one still flagged';why='Withdraw the other proposal in this exercise to see Relay review the remaining change on its own.'}
 if(closed){title='One compatible proposal remains';intro='You kept '+choice+' and withdrew proposal '+withdrawn+' in the lab. Try the login again.';verdict='Relay verified the remaining change';why='The conflict is gone. A check passing does not merge the proposal.'}
 const screen=$('#screen')
 if(choosing){
  screen.innerHTML='<h2>Keep one change</h2><div class="choices"><button data-keep="A">'+icon('mail',23)+'<span>Keep email links<small>Pause Birch’s server change</small></span></button><button data-keep="B">'+icon('lock',23)+'<span>Keep password + code<small>Pause Atlas’s screen change</small></span></button></div>'
 }else{
  const headline=tried?(ok?'Welcome, Maya!':'Sign-in denied'):'Sign in to Orbit'
  const explain=tried?(ok?'Maya reached her dashboard.':'A password and code are required. This screen has no way to enter them.'):link?'Use the link in your sample inbox to sign in.':'Use the sample password and one-time code to sign in.'
  const action=tried?'Try again':link?'Open sample email link':'Use password + code'
  screen.innerHTML='<div class="symbol '+(tried?color:'tag')+'">'+icon(tried?(ok?'check':'cross'):(link?'mail':'lock'),26)+'</div><h2>'+headline+'</h2><p>'+explain+'</p><div class="account row"><b>MK</b> maya@example.test</div><button id="attempt" class="'+(tried?'':'primary')+'">'+action+(tried?'':icon('arrow'))+'</button>'
 }
 const outcome=tried?(ok?'Maya got in':'Maya is locked out'):(ok?'The server accepts this method':'The server rejects this method')
 $('#report').innerHTML='<div class="label2">Step '+(step+1)+' of 4 &nbsp; / &nbsp; Behind the screen</div><h2 style="margin-top:9px">'+title+'</h2><p>'+intro+'</p><div class="flow">'+
 flowRow('window',version===1?'Original screen':'Atlas · Screen',capital(v.offers)+' only')+
 flowRow('server',version===0?'Original server accepts':'Birch · Server accepts',capital(v.accepts.join(' or '))+(version===0?'':' only'))+
 flowRow(ok?'check':'cross',tried?'Login result':'Compatibility test',outcome,ok)+'</div><div class="verdict '+(accepted?'good':'bad')+'">'+icon(accepted?'check':'alert',22)+'<div><strong>'+verdict+'</strong>'+why+'</div></div>'
 $('#badges').innerHTML=badge(true,version===2?'Git · Clean merge':'Git · Clean changes')+badge(accepted,accepted?'Relay · Verified':paused?'Relay · Paused':'Relay · Overlap')
 $('tbody').innerHTML=checks.map(r=>'<tr><td>'+(r.number===101?'A · Atlas':'B · Birch')+'</td><td>'+r.status+'</td><td>'+r.check+'</td><td>'+r.action+'</td></tr>').join('')
 $('#proof').textContent='Atlas reserved screen.json and Birch reserved policy.json. Both reservations succeeded. Git created the combined file tree '+data.tree+' with no text conflict. The server rule checks whether the method on screen is allowed.'
 $('#next').innerHTML=(step<3?['Try Birch’s version','Combine both changes','Resolve conflict'][step]:choosing?'Back to both changes':paused?'Withdraw '+withdrawn+' and recheck':'Try the other choice')+icon('arrow')
}
$('nav').onclick=e=>{const el=e.target.closest('button');if(el)go(Number(el.dataset.step))}
$('#screen').onclick=e=>{
 const el=e.target.closest('button')
 if(!el)return
 if(el.dataset.keep){keep=el.dataset.keep;tried=true}
 else tried=!tried
 render()
 if(innerWidth<681) $('.preview').scrollIntoView({block:'start'})
 else $('#attempt')?.focus({preventScroll:true})
}
$('#reset').onclick=()=>go(0)
$('#next').onclick=()=>{
 if(step<3)return go(step+1)
 if(!keep)return go(2)
 if(closed)return go(3)
 closed=true;tried=false;render()
 if(innerWidth<681)$('.preview').scrollIntoView({block:'start'})
}
render()
