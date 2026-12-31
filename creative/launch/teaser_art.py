"""Headline, action and plan layers for the 30-second teaser."""
import ensemble_art
from art import init,rect,txt,save,typeplane,tick,path,white,ink
mint='#70ffc2'
deep='#046044'
night='#0c1620'
gray='#b6c7de'
for sent in (False,True):
    ensemble_art.request_card(sent,'cart.js','tsrequest')
for key,label,size,color in [
    ('team','Four AI coding agents.',111,white),('one','One repository.',109,white),
    ('who','Who’s changing what?',108,mint),
    ('branches','Map branches.',83,ink),('plans','Share plans.',83,deep),
    ('functions','Reserve a function.',88,ink),('busy','File busy?',95,ink),
    ('queueTitle','Join the queue.',89,ink),('or','Or pick up',94,white),
    ('next','the next issue.',94,mint),('hand','Automatic handoff.',88,white),
    ('warn','Spot overlapping fixes.',82,white),('together','Test them together.',81,white),
    ('twice','Discount applied twice',54,white),('bad','$81',213,'#ff896d'),
    ('good','$90',213,mint),('short','Expected $90',60,white),('fixed','Retest passed',56,mint),
    ('ask1','How do you',98,white),('ask2','coordinate',116,mint),
    ('ask3','your agents?',103,white),('beta','Preparing for private beta',43,gray)
]:
    typeplane('ts'+key,label,size,650,color)
init(328,61)
rect(0,0,328,61,30,'#101b28','#5a6a7d',2)
rect(24,23,15,15,7,mint)
txt(56,30,'Simulated demo',32,650,white,k=-1)
save('tslabel')
for i,s in enumerate(['Run combined test','Keep cart discount','Queue Gold']):
    init(437,94)
    rect(0,0,437,94,22,'#5842df','#a69cff',3)
    txt(219,46,s,39,650,white,'mm',k=-1.4)
    save('tsaction'+str(i),True)
for i,plan in enumerate(['Refresh checkout','Rotate tokens','Load images','Email receipts']):
    init(380,88)
    rect(0,0,380,88,24,night,'#506477',2)
    rect(21,34,20,20,10,['#ab90ff','#689dff','#ffaf43','#50edb6'][i])
    txt(60,43,plan,33,650,white,k=-1.1)
    save('tsplan'+str(i),True)
for key,w,h in [('map',1130,329),('pair',804,486),('scope',804,426),('queue',804,404)]:
    init(w,h)
    rect(0,0,w,h,13,white)
    save('tsback'+key,True)
for ready in (0,1):
    init(875,457)
    rect(0,0,875,457,42,white,'#dae4ed',2)
    txt(54,74,'Independent issues',52,720,ink,k=-2.6)
    for i,(item,state) in enumerate([('#13   Shipping costs','Busy'),('#14   Sales report','Reserved' if ready else 'Available')]):
        y=142+i*143
        rect(42,y,791,122,25,'#edfbf6' if i else '#f6f8fa',deep if ready and i else '#e6e9f0',3)
        txt(75,y+60,item,40,650,ink,k=-1.5)
        txt(798,y+60,state,33,650,deep if i else '#975600','rm')
    save('tsissues'+str(ready),True)
init(433,101)
rect(0,0,433,101,29,white,'#dfe9ed',2)
txt(216,50,'checkout.js',44,550,ink,'mm',True)
save('tscheckout',True)
for i,word in enumerate(['Run local tests','Check callers','Flag weaker tests']):
    init(417,78)
    rect(0,0,417,78,26,night,'#497065',2)
    rect(26,22,33,33,11,'#1c594a')
    tick(33,31,mint,.8)
    txt(80,39,word,33,650,white,k=-1)
    save('tsguard'+str(i),True)
