"""RELAY | In sync. 120 BPM, evaluated in seconds at every shutter sample."""
from math import sin,cos,pi
from pathlib import Path
import sys
import render as r
from render import plane,solid,rot,glow,draw,E,O,pulse,tween,bot,cursor
import ensemble as en
import teaser
from premiere import emblem
direct='direct' in sys.argv
if not direct:
    from conductor_rails import fly
work=Path('tmp/direct' if direct else 'tmp/conductor')
work.mkdir(parents=True,exist_ok=True)
back=r.program((r.root/'conductor.frag').read_text())
back[0]['clean'].value=direct
source=(r.root/'studio.frag').read_text()
source=source.replace('vec3 q=p;', 'vec3 q=p;\n'+(r.root/'conductor_shapes.glsl').read_text(),1)
source=source.replace('if(kind==5)base=', 'if(kind==10)base=vec3(.10,.32,.98); if(kind==11 || kind==5)base=')
r.obj=r.program(source)
kinds=[9,0,1,5]

def line(key,start,end,y,x=960,s=1,delay=.41):
    a=O(start,start+delay)
    b=E(end-.26,end)
    plane('ct'+key,x,y+84*(1-a)-64*b,s*(.97+.03*a),a*(1-b),
          rx=.67*(1-a),blur=3*(1-a)+1.5*b)

def rails(t,start,end,twist=1):
    u=(t-start)/(end-start)
    a=E(start,start+.38)*(1-E(end-.47,end))
    fly(-201+u*1194,twist*(u*1.53-.66),a,119*sin(u*3),54*cos(6*u))

def cast(t):
    meet=E(1.84,2.62)
    swap=E(2.89,3.72)
    gone=E(5.16,5.97)
    if not direct:
        fly(-490+960*O(0,2)+1129*meet,-.51+.75*O(0,1.6),.87*(1-E(.03,.94)))
    line('four',.48,2.13,860)
    line('one',2.09,3.08 if direct else 3.35,825)
    leave=E(2.67,3.05) if direct else swap
    plane('repo',960,598+319*(1-meet),1.12-.21*leave if direct else 1.12,meet*(1-leave),.7*(1-meet))
    for i,k in enumerate(kinds):
        side=i-1.5
        direction=-1 if i<2 else 1
        row=i%2
        a=O(-.21+.12*i,.84+.11*i)
        x=960+side*(431-126*meet+770*(1-a))
        y=457+25*sin(4*t+i)-179*meet+259*(1-a)
        size=347+580*(1-a)-147*meet
        if direct:
            x-=side*158*leave
            y+=179*leave
            size*=1-.68*leave
        else:
            x+=(960+direction*710-x)*swap
            y+=(252+436*row-y)*swap
            x+=direction*1016*gone
            y+=48*swap*sin(t*2.7+i)
        if not direct and 0<meet and swap<1:
            if direction<0:en.wire(x+111,y+25,927,525,meet,meet*(1-swap),27)
            else:en.wire(993,525,x-111,y+25,1-meet,meet*(1-swap),27)
        bot(k,x,y,size,direction*(.38+1.16*(1-a))+.13*cos(t*3+i),
            .12*cos(t*3+i),direction*(.14+.81*(1-a))+.09*sin(t*3+i),1-leave if direct else 1)
        plane('ctname'+str(i),x,y+252-92*meet,.92-.10*meet,O(.53+.10*i,1.03+.1*i)*(1-E(1.93,2.44)))
        if direct:continue
        v=O(3.25+.34*i,3.77+.34*i)
        plane('ctmsg'+str(i),x-direction*(134*v),y+145,.855,v*(1-gone),
              -.53*(1-v),direction*.18,direction*.037)
    if direct:return
    v=O(3.14,3.78)
    hit=E(5.14,5.79)
    s=(376+2150*hit)*v
    if v:
        glow(960,563,s*1.21,s*.41,.25*(1-hit))
        solid(10,960,407-93*(1-v)+87*hit,s,-.14,.24*sin(t*3)+pi*hit,-.11,
              1-E(5.46,5.85),join=t)
    line('group',3.33,5.29,675,delay=.43,s=.83)
    line('chat',4.06,5.35,766,delay=.4,s=.85)
    cursor(1150+192*(1-v),470+164*(1-v),pulse(5.05),v*(1-hit))

def identity(t):
    a=E(5.72,6.20) if direct else E(5.47,6.15)
    out=E(6.96,7.82)
    if not direct:rails(t,5.35,6.37,-1)
    x=471-1508*out
    glow(x,540,1001,1022,.24*a,en.green)
    emblem(x,537,612+376*(1-a),a,1.61*(1-a)+.19*sin(t*2),.17*cos(2*t),-.1*(1-a),-1+2*E(5.95,7.11))
    line('brand',6.0 if direct else 5.82,7.68,468,1230+870*out)
    line('coord',6.07,7.62,635,1230+944*out,.93)

def mapview(t):
    a=E(7.04,7.78)
    pull=E(8.17,9.21)
    out=E(9.61,10.53)
    x=960+1519*(1-a)-1170*out
    y=521+189*(1-a)+613*out
    s=1.43+.098*pull+2.4*out
    yaw=-.62*(1-a)-.13+.18*pull+.59*out
    opacity=a*(1-E(9.91,10.52))
    line('plans',7.31,10.05,170)
    plane('tsbackmap',x,y,s,opacity,0,yaw)
    r.get('tsmap')[0].use()
    draw(teaser.crop_map,x,y,1128*s,325*s,rot(0,yaw),opacity=opacity)
    for i in range(4):
        u=O(7.67+.20*i,8.32+.2*i)
        f=E(7.46+.17*i,8.78+.17*i)
        if not direct and 0<f<1:en.beacon(x+(-391+584*f)*s,y+(-59+i*60)*s,28,opacity)
        plane('ctplan'+str(i),960+(i-1.5)*427,884+309*(1-u)+470*out,1.035,u*opacity,
              rx=.8*(1-u),ry=(i-1.5)*.13)
    f=E(7.51,9.08)
    cursor(425+1122*f-1102*out,765-264*f-125*sin(pi*f)+774*out,
           pulse(9.12),opacity*(1+.8*out),-.21*sin(pi*f))

def conflict(t):
    a=E(9.96,10.64)
    pair=E(12.21,13.14)
    warn=E(14.13,14.86)
    out=E(17.16,18.09)
    x=960-1912*out
    if not direct and pair>0:
        en.wire(x-484,659,x+484,659,E(12.52,14.43),pair*(1-out),44)
    line('remove',10.34,12.81,425,462-783*pair)
    line('uses',12.56,14.30,149)
    line('clash',14.35,17.76,137,x-268,.89)
    line('clash2',14.49,17.76,137,x+309,.89)
    for j,k in enumerate([0,5]):
        f=pair if j else a
        side=2*j-1
        px=x+(336-772*pair if not j else 433+1065*(1-pair))
        py=582+594*(1-a)+15*cos(t*2+j)-14*warn
        size=1.22-.245*pair-.04*warn
        angle=side*(.21-.06*pair)+.07*sin(t*2)
        plane('ctclaim'+str(j),px,py,size,f,-.09,angle,.018*side)
        bot(k,px,py-246*size,237*size,side*.33+.09*cos(t*4),.12*sin(t*4+j),side*.08,f)
    if warn:
        glow(x,583,696,656,.52*warn,(1.,.35,.05))
        solid(12,x,524,208*warn,.1,3.15*(1-warn)+.23*sin(5*t),.04*sin(8*t),warn)
    f=O(14.27,14.87)
    plane('ctalert',x,885+176*(1-f),1.11,f*(1-E(15.57,15.88)),rx=.6*(1-f))
    cursor(x+772-228*E(12.93,14.1)-507*E(14.23,15.07)+1145*E(15.27,16.03),
           911-214*E(12.87,14.12)-83*E(14.18,15.04),pulse(15.12),
           E(12.82,13.32)*(1-E(15.33,16.01)))
    if 15.88<t<18.09:
        # Turn the alert into an instruction while retaining both declarations.
        b=O(15.88,16.35)
        plane('ctwarn',x,889+140*(1-b),.987,b*(1-out),-.09*(1-b),.17*(1-b))

def functions(t):
    a=E(17.30,18.14)
    push=E(19.43,20.89)
    out=E(21.73,22.52)
    x=960+1895*(1-a)
    y=614-1293*out
    size=1.62+.232*push
    yaw=-.19+.233*push
    line('parallel',17.81,20.31,155)
    line('same',20.36,22.04,155)
    plane('tsbackscope',x,y,size,a,-.036,yaw)
    plane('tssplit',x,y,size,a,-.036,yaw)
    plane('ctparallelNote',x,y+size*161,size,a,-.036,yaw)
    for i in range(2):
        sign=i*2-1
        u=O(18.46+.64*i,19.14+.64*i)
        px=x+sign*(324+41*push+335*(1-u))
        py=y-105+9*cos(t*3+i)
        plane('ctfn'+str(i),px,py,.977+.113*push,u,.40*(1-u),.13*sign*(1-push),sign*.019)
        bot(i,px+207,py-67,174*u,sign*.33,.1*sin(t*4),.14*sign)
        solid(11,px+217,py+57,90*u,.08,.23*sin(4*t),-.1,u,join=1-u)

def blocked(t):
    a=E(21.76,22.49)
    out=E(23.53,24.17)
    y=610+1163*(1-a)
    x=960-1994*out
    line('busy',22,23.89,158)
    q=t>=23.50
    s=1.733+.045*E(22.38,23.48)
    plane('tsbackqueue' if q else 'tsbackscope',x,y,s,a,0,.14*(1-a))
    plane('tsqueue' if q else 'tsblocked',x,y,s,a,0,.14*(1-a))
    plane('wbutton0',x-517,y+296,.96-.08*pulse(23.5),a*(1-E(23.42,23.51)))
    b=E(22.19,23.47)
    cursor(x+374-808*b,y-91+406*b-131*sin(pi*b),pulse(23.50),a)

def passwork(t):
    a=E(23.54,24.21)
    if not direct:fly(290+614*(t-24.3),.28*(t-25),.33*pulse(25.06,.37))
    v=E(24.50,25.68)
    out=E(25.95,26.84)
    f=sin(pi*v)
    line('pass',23.89,26.44,162)
    # The camera tracks the lock. Both endpoints drift outward on the close pass.
    pan=-124*sin(2*pi*v)
    x1=406-799*(1-a)-506*f+pan-2103*out
    x2=1514+799*(1-a)+506*f+pan-2103*out
    y=520+47*sin(pi*v)
    if not direct:en.wire(x1+102,y,x2-102,y,v,a*(1-out),39)
    for i,x in enumerate([x1,x2]):
        side=i*2-1
        k=pulse(24.51+i*1.14,.19)
        bot(i,x,y-39*k,364+79*f,.45*side+.18*sin(4*t),.15*cos(4*t+i),side*(.16+.2*k),a)
        state=(1 if t<25.63 else 0) if i else (0 if t<24.57 else 2)
        plane('lease'+str(state),x,823+56*f,1.04+.11*k,a)
    px=x1+250+v*(x2-x1-500)
    size=167+172*f
    if not direct:glow(px,y,size*2.02,size*1.62,.52*a,en.green)
    solid(11,px,y,size,.21*f,2*pi*v+.19,-.12+.21*sin(5*v),a,.73*f)
    plane('ctfile',960-2103*out,826+32*f,1,a)

def issue(t):
    a=E(25.98,26.82)
    lock=E(27.78,28.63)
    out=E(29.32,30.09)
    x=1270+1217*(1-a)-138*lock
    y=566-1232*out
    tx=362-867*E(28.43,28.90)
    line('task',26.49,28.41,466,tx,.87)
    line('task2',26.56,28.43,558,tx,.88)
    plane('ctpick'+str(int(t>=28.45)),x,y,1.14+.23*lock,a,-.042,-.24+.31*lock,.032*(1-lock))
    b=E(26.99,28.42)
    cursor(x+151+199*b,y+307-155*b-154*sin(pi*b),pulse(28.45),a)
    v=E(28.01,28.64)
    bot(1,361-589*(1-v),537-1187*out,306*v,-.43+.18*sin(3*t),.16,-.13,v)
    plane('lease0',359,768-1187*out,.92,v)

def inspect(t):
    a=E(29.39,30.12)
    b=E(30.85,31.77)
    out=E(32.98,33.71)
    x=960-2080*out
    y=599+1182*(1-a)
    line('before',29.79,31.25,169)
    line('weak',31.30,33.30,158,x)
    s=1.21+.095*b
    yaw=-.255+.32*b
    plane('ctdiff'+str(int(t>=31.57)),x,y,s,a,-.04,yaw,.02*(1-b))
    u=E(30.16,31.39)
    v=E(31.65,32.96)
    cursor(x-213+750*u+27*v,y-92+202*u+175*v-31*sin(pi*v),pulse(32.99),u)
    if b:
        solid(12,x+405,155,136*b,.10,.31*cos(4*t)+pi*(1-b),-.12,b)
    # An explicit, human-authored change request.
    if out>0:
        end=E(34.98,35.93)
        xx=1282+1299*(1-out)+1461*end
        yy=595+12*cos(4*t)
        line('back',33.23,35.49,468,392-754*end,.91)
        line('who',33.42,35.57,574,392-754*end,.94)
        bot(0,xx+283,yy-318,247*out,.36+.16*cos(t*3),.11,.11,out)
        plane('ctsend'+str(int(t>=34.88)),xx,yy,1.17,out,-.068,-.146,.014)
        plane('ctnote',xx-73,yy+34,1.16,out,-.068,-.146,.014,crop=E(33.47,34.42))
        cursor(xx+191,yy+312-127*E(33.99,34.83),pulse(34.88),out*(1-end))

def endcard(t):
    if not direct:fly(-225+2417*E(34.88,36.27),-.71+1.68*E(34.9,36.44),.95*pulse(35.62,.32))
    a=E(35.16,36.09)
    lock=E(36.18,36.86)
    x=960-525*lock
    h=768-119*lock
    s=E(36.13,36.41)
    glow(x,508,1329,1143,.23*a,en.green)
    if s<1:emblem(x-6*h/1232,540-164*h/1232+92*(1-a),h*.725+912*(1-a),
                    a*(1-s),1.66*(1-a),.47*(1-a),-.31*(1-a),-1+2*a)
    en.logo(x,540,h,s)
    px=x+235*h/1232
    py=540+201*h/1232
    f=E(35.22,36.67)
    if not direct:en.beacon(px+1332*(1-f),py-sin(pi*f)*422,h*(.125+.37*(1-f)),1-E(36.62,36.96))
    for i in range(0 if direct else 2):
        k=E(36.54+.13*i,37.47+.13*i)
        glow(px,py,126+718*k,126+718*k,.68*(1-k)*s,en.green,.82)
    line('run',36.48,41,472,1271)
    line('stay',38.05,41,608,1271)

def frame(sec):
    # Preserve every dialogue cue after the six-beat edit.
    t=sec+3 if direct else sec
    r.t=t
    day=tween([(0,0),(2.86,0),(3.55,1),(5.15,1),(5.72,0),(7.11,0),(7.68,1),(9.78,1),
               (10.41,0),(17.38,0),(17.99,1),(23.61,1),(24.07,0),(26.24,0),(26.77,1),(33.02,1),(33.62,0)])
    energy=sum(pulse(v,.32) for v in [.27,2.17,3.31,5.59,7.41,10.13,12.68,14.43,17.66,19.75,22.14,23.88,25.04,26.39,29.73,31.56,33.32,35.57])
    heat=E(10.42,14.59)*(1-E(17.33,18.02))
    if direct:
        if t<7.11:day=0
        energy=0
    draw(back,960,540,1920,1080,tm=t,day=day,heat=heat,drive=t*.27,speed=energy,ending=E(35.72,37.51))
    if direct and sec<3.20:
        r.t=sec
        cast(sec)
        r.t=t
    elif not direct and t<5.98:cast(t)
    if 5.35<=t<7.83:identity(t)
    if 7.04<=t<10.54:mapview(t)
    if not direct and 9.88<=t<10.79:rails(t,9.88,10.79)
    if 9.82<=t<18.11:conflict(t)
    if 17.30<=t<22.54:functions(t)
    if 21.76<=t<24.19:blocked(t)
    if 23.54<=t<26.86:passwork(t)
    if 25.98<=t<30.11:issue(t)
    if 29.39<=t<35.95:inspect(t)
    if t>=34.90:endcard(t)
    if not direct:plane('tslabel',231,81,1)

if __name__=='__main__':
    moves=[(a-.273,a+.273) for a in [.29,2.21,3.31,5.58,6.01,7.41,10.14,12.65,
                                    17.69,22.14,23.88,25.07,26.39,29.74,33.32,35.60,36.54]]
    proof=[.45,1.74,2.80,4.85,6.54,8.98,10.99,13.65,15.32,16.94,18.88,21.52,
           23.39,24.38,25.10,25.81,27.67,29.12,30.72,32.55,34.54,35.75,36.98,39.42]
    if direct:
        moves=moves[:2]+[(a-3,b-3) for a,b in moves[4:]]
        proof=proof[:3]+[3.06]+[t-3 for t in proof[4:]]
        r.main(frame,moves,work,'RELAY-In-Sync-37s',proof,37)
    else:
        r.main(frame,moves,work,'RELAY-In-Sync',proof,40)
