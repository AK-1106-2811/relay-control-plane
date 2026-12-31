"""RELAY | Twice. A 40-second checkout story choreographed at 120 BPM."""
from pathlib import Path
from math import sin, cos, pi
import numpy as np
from scipy.ndimage import distance_transform_edt
import render as r
import ensemble as en
import teaser
from render import E,O,pulse,tween,plane,title,solid,bot,glow,draw,rot,cursor

work=Path('tmp/premiere')
sky=r.program((r.root/'premiere.frag').read_text())
metal=r.program((r.root/'ingot.frag').read_text())
# Fit the original R only, leaving its horizontal wordmark for the final lockup.
pixels=np.asarray(en.brand)[404:1316,675:1359,:3].astype('f4')
mask=pixels[:,:,1]>102
sdf=(distance_transform_edt(~mask)-distance_transform_edt(mask))/456.
data=np.stack([sdf,(pixels[:,:,1]-pixels[:,:,0])>40],axis=2).astype('f4')
stamp=r.ctx.texture((684,912),2,data.tobytes(),dtype='f4')
stamp.repeat_x=stamp.repeat_y=False

def emblem(x,y,h,a,yaw,pitch,roll,glint):
    stamp.use()
    draw(metal,x,y,h*1.43,h*1.43,opacity=a,pose=rot(pitch,yaw,roll),gleam=glint)

def copy(key,start,end,y,x=960,s=1):
    title('pr'+key,start,y,end,x,s,.39)

def flight(f,opacity,angle=0):
    # A nested tunnel of actual demo windows, with far planes painted first.
    if opacity<.001:return
    keys=['tssplit','review2','tsissues1','tspair0','tsqueue','tsrequest1']
    for j in range(17,-1,-1):
        d=.91+.81*(j//6)+.19*sin(1.7*j)-f
        if d<.16:continue
        theta=angle+j*2.40+.073*r.t
        x,y=960+1375*cos(theta)/d,540+921*sin(theta)/d
        if abs(x-960)>1050+500/d or abs(y-540)>595+310/d:continue
        plane(keys[j%6],x,y,.96/d,opacity*r.clamp(2.4/d),-.32*cos(theta),
              -.56*cos(theta),.21*sin(theta*1.7),1.5+abs(d-1.46)*1.85)

def opening(t):
    settle=E(1.39,2.04)
    git=E(2.83,3.45)
    out=E(4.01,4.78)
    flight(-.59+settle+git*.64,.55*(1-E(.78,1.9)),.21*t)
    copy('two',.31,1.73,830)
    copy('one',1.73,3.13,187)
    copy('git',2.99,4.53,158)
    for i in [1,0]:
        side=2*i-1
        arrive=O(-.21+.31*i,1.13+.22*i)
        x=960+side*(357+63*settle+1190*out+(1-arrive)*755)
        y=452+sin(t*4+i*1.5)*24-42*settle-17*git+358*(1-arrive)
        v=O(1.66+i*.125,2.23+i*.11)
        plane('tscode'+str(i),x,652+441*(1-v)-29*git,1.25+.06*git,
              v,rx=.61*(1-v),ry=side*(.22-.17*git),rz=.042*side)
        size=558+1190*(1-arrive)-294*settle-49*git+138*out
        bot(i,x,y,size,side*(.36+1.27*(1-arrive))+.13*sin(4*t),.11*cos(t*4),
            side*(.13+.73*(1-arrive)+.45*out)+.09*sin(3*t+i))
    v=O(3.19,3.68)
    plane('prclear',960,837+170*(1-v)-1200*out,1.07+.067*pulse(3.52),v,rx=.7*(1-v))
    b=E(2.66,3.51)
    cursor(1710-515*b+1278*out,1040-166*b-194*sin(pi*b),pulse(3.51),b,-.18*sin(b*pi))

def price(t):
    a=E(4.06,4.68)
    v=E(6.35,6.89)
    end=E(7.46,8.16)
    x=556-1240*end
    for i,(name,left,right) in enumerate([('start',4.31,5.35),('once',5.21,6.86),('twice',6.72,8.09)]):
        copy(name,left,right,310,x)
        copy('price'+str(i),left+.04,right,551,x)
    copy('why',6.91,8.08,761,x)
    for i in range(2):
        if i and v<=0:continue
        xx=1378+944*(1-a)+(-163 if not i else 173)*v+1384*end
        y=523+31*sin(t*3.3)+(-114 if not i else 140)*v
        size=593-164*v+166*end
        glow(xx,y+size*.44,size*1.5,size*.40,.30)
        solid(7,xx,y,size,.27*sin(t*3+i),4.9*(1-a)+2*pi*E(4.98,5.67)+.32*cos(t*3)
              +i*3.14*(1-v)+2.1*end,-.22+.47*i,(v if i else a))

def intro(t):
    arrive=E(7.45,8.25)
    exit=E(9.43,10.17)
    h=650+854*(1-arrive)
    x=465-1455*exit
    glow(x,595,1377,928,.21*arrive,en.green)
    emblem(x,545,h,arrive,1.69*(1-arrive)+.32*cos(t*3),.15*sin(3*t),-.22*(1-arrive),-1+2*E(8,9.5))
    copy('name',8,9.97,465,1234+927*exit)
    copy('line',8.27,9.94,632,1234+1075*exit,.89)
    flight(-.38+1.95*exit,.79*pulse(9.92,.28),-.44)

def map_scene(t):
    a=E(9.62,10.34)
    out=E(13.12,13.89)
    x=960+603*(1-a)
    y=541+506*(1-a)-1245*out-37*E(11.29,12.21)
    s=.46+1.01*a+.08*E(10.56,12.09)
    angle=-.54*(1-a)-.105+.14*E(10.51,12.5)
    copy('plans',9.98,11.84,172)
    copy('intents',11.63,13.56,172)
    plane('tsbackmap',x,y,s,a,0,angle)
    r.get('tsmap')[0].use()
    draw(teaser.crop_map,x,y,1128*s,325*s,rot(0,angle),opacity=a)
    for i in range(4):
        f=E(10.42+.19*i,11.81+.23*i)
        if 0<f<1:en.beacon(x+(-388+576*f)*s,y+(-59+60*i)*s,32,a)
        v=O(11.51+.23*i,12.13+.23*i)
        plane('tsplan'+str(i),960+(i-1.5)*418,888+336*(1-v)-1151*out,1.05,
              v,rx=.84*(1-v),ry=(i-1.5)*.124)
    cursor(523+1024*E(10.45,11.95)+705*E(12,12.83),831-314*E(10.17,11.58),
           pulse(12),E(9.93,10.41)*(1-E(12.12,12.78)))

def reserve(t):
    a=E(13.16,13.92)
    hold=E(15.46,16.26)
    block=E(18.12,18.81)
    out=E(19.91,20.44)
    copy('split',13.51,16.18,155)
    copy('both',15.99,18.60,155)
    copy('busy',18.45,20.25,155)
    x=960-1922*block
    y=618+1251*(1-a)
    s=1.64+.225*hold
    angle=-.195+.23*hold
    plane('tsbackscope',x,y,s,a,-.035,angle)
    plane('tssplit',x,y,s,a,-.035,angle)
    for i in range(2):
        side=i*2-1
        onset=13.91+i*.91
        f=O(onset,onset+.51)
        px=x+side*(333+28*hold+339*(1-f))
        py=503+10*sin(t*3+i)
        plane('prfn'+str(i),px,py,.955+.105*hold+.075*pulse(onset+.33),f,
              .42*(1-f),side*.14*(1-hold),.028*side*(1-hold))
        bot(i,px+212,py-55,(189+28*hold)*f,side*.32+.13*sin(t*3),-.06,.14*side,f)
    if block:
        x=960+1918*(1-block)-1971*out
        s=1.74+.05*E(18.67,19.98)
        q=t>=19.89
        plane('tsbackqueue' if q else 'tsbackscope',x,615,s,block,0,.11*(1-block))
        plane('tsqueue' if q else 'tsblocked',x,615,s,block,0,.11*(1-block))
        plane('wbutton0',x-516,912,.94-.08*pulse(19.88),block*(1-E(19.81,19.9)))
        f=E(18.57,19.85)
        cursor(x+428-830*f,532+408*f-90*sin(pi*f),pulse(19.88),block)

def handoff(t):
    v=E(19.88,20.42)
    out=E(21.26,21.91)
    l=384-941*(1-v)-1300*out
    h=1536+938*(1-v)-2320*out
    travel=E(20.39,21.08)
    title('tshand',20.02,196,21.66)
    if h>l+300:en.wire(l+137,530,h-137,530,travel,v*(1-out),99)
    plane('tscheckout',960,390-826*out,1.02,v)
    for i,x in enumerate((l,h)):
        bot(i,x,526-42*pulse(20.4+.68*i,.19),418,(2*i-1)*.41+.13*sin(4*t),
            .07*cos(4*t),.17*(2*i-1))
        state=(1 if t<21 else 0) if i else (0 if t<20.48 else 2)
        plane('lease'+str(state),x,835,1.15,v*(1-out))
    glow(h-119,477,673,673,.44*pulse(21.04,.22),en.green)

def issue(t):
    a=E(21.23,21.90)
    v=E(22.58,23.34)
    leave=E(23.38,24.1)
    x=1296+1319*(1-a)-233*v
    y=538+21*cos(2*t)-1288*leave
    tx=357-108*v
    copy('parallel',21.48,22.91,464,tx,.93)
    copy('next',21.62,22.93,564,tx,.93)
    plane('tsissues'+str(int(t>=22.88)),x,y,1.16+.18*v,a,-.063,-.19+.29*v,.025)
    cursor(x+178,y+137+311*(1-E(21.94,22.86)),pulse(22.88),a)

def echo(t):
    a=E(23.38,24.09)
    v=E(25.11,25.84)
    copy('twin',23.7,25.62,468,441)
    copy('files',23.86,25.61,577,441)
    for i in range(2):
        x=1115+i*479+(1-a)*329-v*1785
        y=463+1284*(1-a)+27*sin(4*t+i)
        solid(7,x,y,438,.15*sin(5*t),.34*(2*i-1)+pi*2*(1-E(23.48+i*.22,24.54+i*.17)),.14*(2*i-1),a)
        plane('prfile'+str(i),x,y+331,.94,a)

def combined(t):
    a=E(25.13,25.92)
    push=E(26.86,27.69)
    result=E(27.93,28.53)
    leave=E(29.79,30.41)
    x=960+2035*(1-a)-319*result
    y=588-49*result-1258*leave
    s=1.49+.083*push-.203*result
    angle=-.22*(1-push)+.096*result
    copy('flag',25.41,27.14,149)
    copy('test',26.96,28.31,135)
    step=int(t>=28)+int(t>=29.12)
    plane('tsbackpair',x,y,s,a,-.011,angle)
    plane('tspair'+str(step),x,y,s,a,-.011,angle)
    for i in range(2):
        show=O(25.79+i*.42,26.28+i*.42)*(1-E(26.88,27.43))
        plane('wdiscount'+str(i),x+(i*2-1)*196*s,y-52*s,1.05,show)
    v=E(26.93,27.37)*(1-E(27.94,28))+E(28.31,28.76)*(1-E(29.06,29.12))
    bx=x-s*(224-3*result)
    by=y+193*s
    hit=pulse(28)+pulse(29.12)
    if 28.13<t<29.13:plane('prmatte',x-155,by,1,E(28.27,28.45)*(1-E(29.06,29.12)))
    plane('wbutton'+str(1+int(t>=28.11)),bx,by,1-.09*hit,v)
    cursor(bx+176+885*(1-E(26.77,27.94)),by+25-291*(1-E(26.83,27.93)),
           hit,E(26.73,27.28)*(1-E(29.4,29.64)))
    rx=1532+740*(1-result)
    ry=-1040*leave
    for key,l,h,dy in [('twice',28,29.16,371),('bad',28.07,29.15,535),('short',28.16,29.16,694),
                         ('good',29.06,30.25,535),('fixed',29.12,30.24,694)]:
        title('ts'+key,l,ry+dy,h,rx,.99,.29)
    solid(7 if step<2 else 8,rx,ry+207,232*result,.19*sin(t*3),.17+1.42*pulse(29.12,.14),-.14,a)

def review(t):
    a=E(29.65,30.41)
    v=E(30.82,31.65)
    end=E(33,33.55)
    x=960-2110*end
    y=651+1213*(1-a)-59*v
    s=1.066+.17*v
    theta=-.23+.27*v
    title('review',29.93,148,31.39)
    plane('issue',x,y-321*s,s,a,-.041,theta,-.018)
    state=int(t>=31.51)+int(t>=32.23)
    plane('review'+str(state),x,y+19*s,s,a,-.04,theta,.009)
    cursor(1740-272*E(32.12,33)-end*2120,1036-212*E(32.12,33),
           pulse(33),E(32.01,32.54)*(1-end))
    if t>32.92:
        clear=E(34.94,35.72)
        x=1327+(1-end)*1250+clear*1380
        y=548+10*cos(t*3)
        plane('tsrequest'+str(int(t>=34.48)),x,y,1.08,end,-.085,-.15,.014)
        plane('note',x-16,y+37,1.08,end,-.085,-.15,.014,crop=E(33.22,34.04))
        cursor(x+190,y+318-136*E(33.83,34.46),pulse(34.48),end*(1-clear))
        copy('you',33.34,35.62,474,408-773*clear)
        copy('ship',33.52,35.62,593,408-773*clear)

def close(t):
    entry=E(35.05,36.08)
    lock=E(36.14,36.90)
    x=960-514*lock
    h=750-117*lock
    y=540
    s=E(36.04,36.33)
    glow(x,553,1310,1123,.17*entry,en.green)
    if s<1:
        emblem(x-6*h/1232,y-164*h/1232+105*(1-entry),h*.725+782*(1-entry),entry*(1-s),2.19*(1-entry),-.54*(1-entry),.22*(1-entry),-1.3+2.6*entry)
    en.logo(x,y,h,s)
    px=x+235*h/1232
    py=y+201*h/1232
    f=E(35.18,36.63)
    en.beacon(px+1244*(1-f),py-sin(pi*f)*379,h*(.125+.32*(1-f)),1-E(36.57,36.96))
    for i in range(2):
        k=E(36.48+.1*i,37.44+.12*i)
        glow(px,py,126+715*k,126+715*k,.64*(1-k)*s,en.green,.81)
    copy('run',36.54,41,474,1276)
    copy('stay',38.03,41,607,1276)

def frame(t):
    r.t=t
    light=tween([(0,1),(4.04,1),(4.69,0),(9.62,0),(10.24,1),(19.95,1),
                 (20.42,0),(29.74,0),(30.22,1),(35,1),(35.64,0)])
    warm=tween([(0,0),(4.56,0),(6.92,.91),(7.56,.91),(8,0),(23.35,0),
                (23.98,.91),(25.21,.91),(25.82,.14),(27.96,.14),(28.29,.62),(29.11,.62),(29.45,0)])
    energy=sum(pulse(sec,.30) for sec in [.2,1.69,3.17,4.37,7.84,9.92,13.59,18.48,20.17,21.5,23.74,25.53,28.24,30.01,33.25,35.46])
    draw(sky,960,540,1920,1080,tm=t,light=light,warm=warm,drive=.23*t+.44*energy,
         energy=energy,finish=E(35.4,36.69))
    if t<4.79:opening(t)
    if 4.06<=t<8.17:price(t)
    if 7.45<=t<10.23:intro(t)
    if 9.62<=t<13.91:map_scene(t)
    if 13.16<=t<20.46:reserve(t)
    if 19.88<=t<21.92:handoff(t)
    if 21.23<=t<24.12:issue(t)
    if 23.38<=t<25.85:echo(t)
    if 25.13<=t<30.32:combined(t)
    if 29.65<=t<35.77:
        flight(-.31+.22*(t-30),.32*E(29.85,30.5)*(1-E(34.1,34.94)),.17*t)
        review(t)
    if 34.93<t<36.04:flight(-.72+2.86*E(34.91,36.08),.91*pulse(35.51,.29),.24)
    if t>=35.05:close(t)
    plane('tslabel',231,81,1)

if __name__=='__main__':
    moves=[(a-.265,a+.27) for a in [.27,1.71,3.18,4.42,5.32,6.7,7.86,9.92,13.56,18.45,
                                    20.17,21.57,23.74,25.50,28.22,30.,33.25,35.51,36.52]]
    proof=[.78,2.54,3.88,5.8,7.27,8.96,10.82,12.89,14.49,17.26,19.58,20.86,22.58,24.72,
           26.86,27.92,28.89,29.67,30.89,32.78,34.76,36.11,37.28,39.55]
    r.main(frame,moves,work,'RELAY-Premiere',proof,40)
