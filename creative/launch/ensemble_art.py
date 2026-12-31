"""Create the added launch scenes. Importing art also builds the shared first-cut plates."""
from art import init, rect, path, txt, typeplane, save, agent, tick, white, ink, muted, line

green = '#06794c'
accent = '#70f5a6'
dark = '#0d1720'
subtle = '#e7ebf0'
for name, caption, size, color in [
    ('trio','Three coding agents.',108,white),
    ('github','One GitHub repo.',108,white),
    ('claim','Reserve files',104,ink),
    ('early','before editing.',104,green),
    ('busy','File taken?',102,white),
    ('handoff','Automatic handoff.',92,white),
    ('match','Same fix?',107,ink),
    ('overlap','Duplicate fix detected',63,white),
    ('review','AI-assisted review',90,ink),
    ('decision','You decide',98,ink),
    ('ship','what ships.',98,green),
    ('run','Run more agents.',86,white),
    ('control','Stay in control.',86,accent),
    ('demo','Scan to try Relay',32,white),
]:
    typeplane(name,caption,size,650,color)

def panel(w,h):
    init(w,h)
    rect(0,0,w,h,34,white,'#dfe7ed',2)

def branch(x,y,c):
    for u,v in [(0,-17),(0,17),(29,-17)]:
        rect(x+u-6,y+v-6,12,12,6,None,c,3)
    path([(x,y-12),(x,y+11)],c,3)
    path([(x,y+9),(x+4,y+3),(x+22,y-2),(x+29,y-10)],c,3)

def badge(x,y,w,caption,active=True):
    c=green if active else '#99500b'
    rect(x,y,w,53,26,'#daf8e7' if active else '#fff1ce')
    rect(x+20,y+21,11,11,6,c)
    txt(x+44,y+26,caption,25,650,c)

init(615,116)
rect(0,0,615,116,58,dark,'#587376',2)
branch(62,58,accent)
txt(131,57,'acme / storefront',40,550,white,'lm',True)
save('repo',True)
init(158,158)
rect(0,0,158,158,42,dark,'#415463',3)
save('housing',True)
panel(474,116)
rect(25,24,68,68,12,'#3478fa')
txt(59,58,'TS',25,720,white,'mm')
txt(116,57,'pricing.ts',38,550,ink,'lm',True)
save('pricing',True)
for j,(text,fg,bg) in enumerate([
    ('Reserved','#74ffaf','#103a2c'),('Waiting','#ffcb61','#3a2d1a'),
    ('Released','#d6e0ed','#212b35'),('Wait in line',dark,'#80f6af')]):
    init(334,87)
    rect(0,0,334,87,43,bg,fg if j<3 else None,2)
    txt(167,42,text,36,650,fg,'mm',k=-1.2)
    save('lease'+str(j))

# Simplified File leases page with two active reservations and an eligible waiter.
for state in range(4):
    panel(980,644)
    branch(53,60,green)
    txt(115,59,'acme / storefront',28,550,muted,'lm',True)
    path([(0,117),(980,117)],line)
    txt(46,185,'File leases',54,720,k=-2.6)
    rect(692,151,242,71,18,dark)
    txt(813,186,'+  New lease',28,650,white,'mm')
    for j,(label,filename) in enumerate([('Blue','pricing.ts'),('Mint','receipt.ts'),('Gold','pricing.ts')]):
        if state<=j: break
        y=262+113*j
        rect(42,y,896,99,21,'#f5f8fc' if j!=2 else '#fffaf1',line,1)
        if j!=1: agent(70,y+26,int(j==2),46)
        else:
            rect(70,y+26,46,46,15,'#28d49b')
            rect(76,y+36,34,24,9,ink)
            for z in (86,98):rect(z,y+42,4,10,2,white)
            txt(128,y+48,label,34,650)
        txt(312,y+50,filename,33,550,ink,'lm',True)
        badge(695,y+23,210,'File busy' if j==2 else 'Reserved',j!=2)
    if state<3:
        for j in range(state,3):
            y=262+113*j
            rect(42,y,896,99,21,'#f6f8fa')
            rect(72,y+38,161,21,10,subtle)
            rect(311,y+38,212,21,10,subtle)
            rect(714,y+29,172,41,19,subtle)
    save('reservations'+str(state),True)

for selected in (False,True):
    panel(1190,590)
    txt(49,69,'Competing fixes',47,720,k=-2)
    rect(897,38,236,62,31,'#fff1ce')
    txt(1015,69,'Duplicate',30,650,'#9b4f04','mm')
    path([(0,129),(1190,129)],line)
    txt(52,195,'Both changes apply the same coupon.',49,650,k=-2.2)
    for i,n in enumerate(['cart.ts','checkout.ts']):
        x=49+561*i
        active=selected and not i
        rect(x,262,529,147,22,'#edfdf4' if active else white,green if active else line,3)
        agent(x+24,285,i,46)
        txt(x+491,308,('Keep working' if active else 'Pause retries') if selected else '#'+str(241+i),27,650,green if active else muted,'rm')
        txt(x+24,367,n,32,550,ink,'lm',True)
    if selected:
        rect(51,477,34,34,9,green)
        tick(56,485,white)
        txt(104,493,'Link this file pair',30,650)
    else:
        txt(51,493,'Choose which change should lead.',28,550,muted)
    rect(667,453,470,85,20,dark)
    txt(902,493,'Pause #242 and link files' if selected else 'Compare fixes',31,650,white,'mm',k=-.8)
    save('conflict'+str(int(selected)),True)

# Verification is optional. The simulated pull request misses one issue requirement.
panel(1190,155)
rect(38,42,70,70,20,'#def8eb')
rect(55,59,36,36,18,None,green,4)
rect(70,74,6,6,3,green)
txt(137,53,'GitHub issue  #42',28,550,muted)
txt(138,102,'Apply the coupon once. Test repeat use.',41,650,k=-1.5)
save('issue',True)
for state in range(4):
    panel(1190,472)
    branch(54,60,green)
    txt(118,60,'#241   Apply cart discount',42,650,k=-1.7)
    path([(0,120),(1190,120)],line)
    for i,caption in enumerate(['Apply coupon once','Test repeat use']):
        y=160+i*90
        checked=state>i
        color='#ab5105' if i else green
        rect(53,y+3,47,47,24,('#fff0d5' if i else '#dbfaeb') if checked else subtle)
        if checked and not i: tick(65,y+17,green)
        if checked and i: txt(77,y+26,'!',29,720,color,'mm')
        txt(126,y+26,caption,36,550,ink,k=-1.1)
        txt(1123,y+26,(['Passed','Missing test'][i] if checked else 'Checking...'),32,650,color if checked else muted,'rm')
    rect(48,342,1093,87,22,'#f3f5fa')
    txt(82,384,'Needs review' if state<3 else 'Changes requested',32,650,muted if state<3 else green)
    rect(782,342,359,87,21,dark if state<3 else green)
    txt(961,384,'Request changes' if state<3 else 'Sent to Blue',31,650,white,'mm')
    save('review'+str(state),True)

def request_card(sent,filename='cart.ts',key='request'):
    panel(940,484)
    agent(48,45,0,51)
    txt(889,71,'#241   '+filename,30,550,muted,'rm',True)
    txt(47,172,'Request changes' if not sent else 'Changes requested',49,650,k=-2)
    rect(49,232,842,86,18,'#f6f9fa',line,2)
    rect(48,358,844,81,19,green if sent else dark)
    txt(470,397,'Sent to Blue' if sent else 'Send change request',32,650,white,'mm')
    save(key+str(int(sent)),True)
for sent in (False,True):
    request_card(sent)
init(761,60)
txt(0,29,'Test applying the coupon twice.',38,550,ink,k=-1.26)
save('note')

# The long cut opens the pair into separate, selectable review cards.
typeplane('choose','Which fix stays?',90,650,white)
for i,name in enumerate(['Blue','Gold']):
    for chosen in (False,True):
        active=chosen and i==0
        init(646,624)
        rect(0,0,646,624,47,'#f8fcff' if not active else '#ecfff6',
             '#5ef5ab' if active else '#d3e0ed',7 if active else 2)
        txt(45,64,name,45,720,ink,k=-2)
        txt(599,65,'#24'+str(1+i),31,550,muted,'rm',True)
        txt(323,420,['cart.ts','checkout.ts'][i],39,550,ink,'mm',True)
        fill=green if active else '#e2e6ef' if chosen else dark
        rect(47,490,552,88,23,fill)
        label=['Keep working','Paused'][i] if chosen else 'Keep '+name
        txt(323,533,label,37,650,white if not chosen or active else muted,'mm',k=-1)
        save('pick'+str(i)+str(int(chosen)),True)
