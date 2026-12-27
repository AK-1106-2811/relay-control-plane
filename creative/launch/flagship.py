"""In Sync | 55 s flagship. All positions are in 1920 by 1080 design space."""
from math import sin, cos, pi
from pathlib import Path
import sys
from PIL import Image
import conductor as c
import render as r
from render import plane, solid, bot, glow, draw, rot, E, O, pulse, cursor, title

work = Path('tmp/flagship')
work.mkdir(exist_ok=True,parents=True)
name = 'RELAY-In-Sync-55s'
c.direct = True
c.back[0]['clean'].value = True

def text(key,start,end,y=152,x=960,s=1):
    title('fs'+key,start,y,end,x,s,.4)

def opening(t):
    # Pull the two nearest faces past the lens, then bank into an arc around the repo.
    gather = E(1.49,2.22)
    orbit = E(2.39,3.87)
    exit = E(3.54,4.18)
    c.line('four',.25,1.82,852)
    text('repo',1.75,2.88,843)
    text('hook',2.82,4.01,849)
    plane('repo',960,548+366*(1-gather),1.08-.15*exit,gather*(1-exit),.67*(1-gather))
    for i,k in enumerate(c.kinds):
        side = i-1.5
        settle = O(-.15+.07*i,.85+.072*i)
        theta = side*.56+.48*orbit-.13*gather
        depth = 1+gather*.19*cos(theta*1.8)
        x = 960+side*(420+610*(1-settle))*(1-gather)+656*sin(theta)*gather
        y = 429+24*sin(t*3+i)+191*(1-settle)-gather*(196-104*(1-cos(theta*2)))
        size = (326+455*(1-settle)-135*gather)*depth
        bot(k,x+(472-x)*exit,y+235*exit,size*(1-.75*exit),
            side*.27+.94*(1-settle)+.4*orbit,.11*cos(t*3+i)-.18*gather,
            .11*sin(4*t+i)+side*.12+.65*(1-settle),1-exit)
        plane('ctname'+str(i),x,y+240,.94,O(.38+i*.11,.89+i*.11)*(1-gather))

def dashboard(t):
    # Give every lane a clear hold before following the blue plan in.
    enter = E(4.82,5.58)
    push = E(5.61,7.48)
    leave = E(7.68,8.57)
    alpha = enter*(1-E(7.98,8.57))
    x,y = 960+1600*(1-enter)-1380*leave,530+87*(1-enter)+624*leave
    s = 1.40+.095*push+1.75*leave
    yaw = -.65*(1-enter)-.105+.12*push+.42*leave
    c.line('plans',5.03,8.15,140)
    plane('tsbackmap',x,y,s,alpha,0,yaw)
    r.get('tsmap')[0].use()
    draw(c.teaser.crop_map,x,y,1128*s,325*s,rot(0,yaw),opacity=alpha)
    for i in range(4):
        a = O(5.49+.19*i,6.08+.19*i)
        plane('ctplan'+str(i),960+(i-1.5)*425,897+255*(1-a)+418*leave,1.018,
              a*alpha,.88*(1-a),.106*(i-1.5))
    u = E(5.66,7.5)
    cursor(446+902*u-1159*leave,719-240*u-98*sin(pi*u)+643*leave,
           pulse(7.49),alpha*.78)

def reservations(t):
    a = E(15.28,16.12)
    push = E(17.44,18.96)
    out = E(19.58,20.3)
    x,y = 960+1910*(1-a),615-1300*out
    c.line('parallel',15.8,18.1,144)
    c.line('same',18.11,19.94,144)
    plane('fsCode',x,y,1.04+.085*push,a,-.04,-.165+.21*push)
    for i in range(2):
        side = i*2-1
        u = O(16.11+.62*i,16.79+.62*i)
        px = x+side*(365+31*push+353*(1-u))
        py = y-12+8*cos(3*t+i)
        plane('fsFn'+str(i),px,py,1.045+.112*push,u,.49*(1-u),
              .15*side*(1-push),side*.024)
        bot(i,px+221,py-86,165*u,side*.31,.1*sin(t*4),.14*side)
        solid(11,px+237,py+59,95*u,.09,.29*sin(4*t),-.13,u,join=1-u)

def queue(t):
    a = E(19.58,20.3)
    x,y = 960-1940*E(21.31,22.03),600+1260*(1-a)
    c.line('busy',19.91,21.76,146)
    plane('fsQueue'+str(int(t>=21.3)),x,y,1.09+.061*E(20.24,21.33),a,0,.19*(1-a))
    u = E(20.25,21.31)
    cursor(x+482-827*u,y+37+185*u-153*sin(pi*u),pulse(21.3),.86*a)

def handoff(t):
    a = E(21.33,22.05)
    v = E(22.16,23.45)
    f = sin(pi*v)
    leave = E(23.76,24.57)
    pan = -171*sin(2*pi*v)-2100*leave
    c.line('pass',21.74,24.26,151)
    # Follow the opening shackle through a half barrel roll at close range.
    gap = 548+847*(1-a)+439*f
    for i in range(2):
        sign = i*2-1
        x = 960+pan+sign*gap
        k = pulse(22.19+i*1.25,.2)
        bot(i,x,512-49*k+69*f,355+86*f,sign*.42+.15*sin(t*4),
            .15*cos(t*4+i),sign*(.16+.21*k),a)
        plane(f'fsOwner{i}{int(t>=22.23+1.17*i)}',x,832+69*f,1+.08*k,a)
    x = 960+pan+(2*v-1)*(gap-243)
    y = 509+26*f
    glow(x,y,736*f+215,632*f+151,.31*a,c.en.green)
    solid(11,x,y,174+243*f,.29*f,2*pi*v+.17,-.13+.43*sin(5*v),a,.83*f)
    plane('ctfile',960-2100*leave,832+67*f,.94,a)

def checkout(t):
    a = E(27,27.79)
    join = E(29.45,30.42)
    pay = E(30.98,31.82)
    turn = E(32.34,33.18)
    leave = E(35.16,35.92)
    x = 960-2040*leave
    text('pass',27.51,29.85)
    text('each',28.05,29.91,918)
    text('combined',29.92,32.1)
    text('twice',32.11,35.64,153,x-331,.94)
    text('over',32.35,35.64,153,x+342,.94)
    for i,k in enumerate([0,9]):
        side = 2*i-1
        u = O(27.17+.29*i,28.27+.29*i)
        px = 960+side*(407+1004*(1-u)+965*join)
        py = 644+16*cos(t*3+i)-50*join
        plane('fsBranch'+str(i),px,py,1.12,a*u,.07,.16*side*(1-join),.021*side)
        bot(k,px-130,py-247,253*u,.24*side,.14*sin(t*4),side*.11,a*u)
        # Carry both raised percentage tokens out of the branch cards.
        take = E(29.47+i*.23,30.42+i*.34)
        size = 158+125*take+124*sin(pi*take)
        tx = (960+side*(407+1004*(1-u))+155)*(1-take)+(960+side*392)*take
        ty = 385+44*take-81*sin(pi*take)+1137*turn
        glow(tx,ty,2.26*size,1.7*size,.20*a*u*(1-turn),c.en.green)
        solid(7,tx,ty,size,.19*sin(t*3),side*(.34+2*pi*take+.15*sin(t*4)),
              side*.14+.29*sin(pi*take),a*u*(1-turn))
        f = pay if i else join
        plane('fsMath'+str(i),960+side*393,737+(1-f)*302+1072*turn,1.033,f,
              -.47*(1-f),.16*side,.017*side)
    text('local',30.24,32.36,939)
    if turn:
        for i in range(2):
            side = 2*i-1
            b = O(32.52+.92*i,33.2+.92*i)
            px = x+side*413
            glow(px,514,1010,767,.32*b,(1,.22,.03) if not i else c.en.green)
            plane('fsexpected' if i else 'fstotal',px,358-109*(1-b),1,b)
            plane('fsgood' if i else 'fsbad',px,563-177*(1-b),1+.15*(1-b),
                  b,-.72*(1-b),side*.24*(1-b))
        solid(12,x,556,207*turn,.12,.28*sin(4*t)+pi*(1-turn),-.09,turn)
        plane('fscalc',x,859,1.13,turn)

def compare(t,prefix='fs'):
    enter = E(35.19,35.93)
    swap = E(38.71,39.86)
    out = E(40.61,41.39)
    x = 960+1819*(1-enter)+83-156*swap
    y = 607-1287*out
    text('review',35.54,38.08)
    text('choose',38.13,40.98)
    s = 1.035+.073*E(36.03,37.92)
    plane(prefix+'Compare'+str(int(t>=38.61)+int(t>=39.86)),x,y,s,enter,
          -.038,-.26+.19*E(35.77,38.3)+.19*swap,.024*(1-swap))
    u = E(36.2,38.59)
    cursor(x+276-550*u+744*swap,y-61+287*u-191*sin(pi*swap),
           pulse(38.61)+pulse(39.86),enter*.81)

def review(t,prefix='ct'):
    a = E(40.62,41.39)
    out = E(43.62,44.43)
    x = 960-2110*out
    b = E(41.58,42.55)
    y = 593+1190*(1-a)
    if prefix=='rc':
        title('rcweak',41.08,151,44.01,x-78)
    else:
        text('weak',41.08,44.01,151,x)
    plane(prefix+'diff'+str(int(t>=42.33)),x,y,1.24+.065*b,a,-.04,-.212+.27*b)
    v = E(42.6,43.94)
    cursor(x-225+665*b+59*v,y-94+196*b+167*v,pulse(43.96),.83*a)
    solid(12,x+455,151,137*b,.1,.27*cos(4*t)+pi*(1-b),-.09,b)
    if out:
        end = E(46.89,47.6)
        xx,yy = 1280+1385*(1-out)+1560*end,573+9*cos(4*t)
        c.line('back',44.02,47.25,442,392-785*end,.9)
        c.line('who',44.14,47.29,551,392-785*end,.93)
        bot(0,xx+281,yy-316,248*out,.36+.14*cos(t*3),.11,.11,out)
        plane(prefix+'send'+str(int(t>=46.23)),xx,yy,1.18,out,-.068,-.135,.014)
        plane(prefix+'note',xx-32 if prefix=='rc' else xx-73,yy+34,1.16,out,-.068,-.135,.014,crop=E(44.34,45.47))
        cursor(xx+174,yy+317-126*E(45.37,46.2),pulse(46.23),
               .84*out*(1-E(46.23,46.5)))
        text('block',46.19,47.28,916,xx)

def github(t,prefix='fs'):
    a = E(46.94,47.62)
    out = E(50.33,51.18)
    x,y = 960-1810*(1-a),604+1162*out
    b = E(48.68,50.11)
    text('update',47.19,49.21)
    text('checked',49.28,50.95)
    plane(prefix+'Git'+str(int(t>=48.61)+int(t>=49.54)),x,y,1.15+.05*b,a,
          -.08+.1*b,-.14+.24*b)
    cursor(x+518-56*E(47.57,48.59),y+64+149*E(47.57,48.59),pulse(48.6),
           .84*a*(1-E(48.61,48.88)))
    u = O(49.40,49.93)
    solid(8,x+418,y+181,198*u,.125,1.58*(1-u)+.18*sin(4*t),-.13*(1-b),u)

def frame(t):
    r.t = t
    day = r.tween([(0,0),(4.96,0),(5.5,1),(7.92,1),(8.46,0),(15.35,0),(16,1),
                   (21.4,1),(21.96,0),(24,0),(24.55,1),(27.18,1),(27.72,0),
                   (35.37,0),(35.86,1),(43.75,1),(44.32,0),(47.09,0),(47.53,1),
                   (50.47,1),(51.03,0)])
    heat = E(8.5,12.72)*(1-E(15.43,16))+E(30.14,32.72)*(1-E(35.28,35.95))
    draw(c.back,960,540,1920,1080,tm=t,day=day,heat=heat,drive=t*.27,speed=0,ending=E(50.66,52.39))
    if t<4.22: opening(t)
    if 3.71<t<5.84:
        r.t = t+2
        c.identity(r.t)
    r.t = t
    if 4.81<t<8.58: dashboard(t)
    if 7.87<t<16.12:
        r.t = t+2
        c.conflict(r.t)
    r.t = t
    if 15.27<t<20.32: reservations(t)
    if 19.57<t<22.04: queue(t)
    if 21.32<t<24.58: handoff(t)
    if 23.73<t<27.73:
        r.t = t+2.22+.17*E(26.48,27.51)
        c.issue(r.t)
    r.t = t
    if 26.99<t<35.94: checkout(t)
    if 35.18<t<41.41: compare(t)
    if 40.61<t<47.63: review(t)
    if 46.93<t<51.2: github(t)
    if t>=50.26:
        r.t = t-15.1
        c.endcard(r.t)

moves = [(s-.25,s+.25) for s in [.35,1.86,3.93,5.27,8.16,10.65,15.7,19.96,21.67,22.79,
                                 24.17,27.4,29.97,32.73,35.57,40.98,44.06,47.29,50.78,51.68]]
proof = [1.35,3.36,4.7,6.83,13.65,18.71,21.13,22.82,23.59,26.69,29.19,31.89,
         34.74,37.91,40.38,43.49,45.86,46.77,48.39,49.44,50.31,51.68,52.78,54.64]

def poster(t):
    r.t = t
    draw(c.back,960,540,1920,1080,tm=2.,day=0.,heat=0.,drive=.27,speed=0,ending=.15)
    glow(507,534,2290,1711,.96,(.017,.033,.068))
    c.en.logo(1736,169,190)
    for k,(x,y,w,roll) in zip(c.kinds,[(1125,310,288,-.21),(1465,455,360,.15),
                                       (1096,706,328,-.13),(1562,789,250,.23)]):
        bot(k,x,y,w,-.36 if x>1300 else .32,.13,roll)
    plane('fstitle',462,385)
    plane('fstitle2',443,545)
    plane('fstitle3',458,724)

if __name__ == '__main__':
    if 'cover' in sys.argv:
        pixels = r.photograph(.73,poster,[(3,4)])
        Image.frombytes('RGBA',r.final.size,pixels).convert('RGB').save(
            r.delivery/(name+'-Cover.jpg'),quality=96,subsampling=0)
    else:
        r.main(frame,moves,work,name,proof,55)
