"""RELAY | Who’s changing what? A 30 s private beta teaser."""
from pathlib import Path
from math import sin, cos, pi
import render as r
import ensemble
from render import E,O,pulse,tween,plane,title,solid,bot,glow,draw,rot,cursor
from ensemble import sky,room,logo,beacon,green,wire

work=Path('tmp/teaser')
crop_map=r.program("""#version 330
in vec2 uv;
out vec4 frag;
uniform sampler2D src;
uniform float opacity;
void main(){
    vec4 col=texture(src,uv*vec2(1.,.670));
    frag=vec4(col.rgb,col.a*opacity);
}""")

def text(key,start,y,end,x=960,s=1,delay=.45):
    title('ts'+key,start,y,end,x,s,delay)

def open_team(t):
    gather=E(1.32,2.15)
    swoop=E(4.33,5.26)
    room(.33+gather*.67+swoop,.37*(1-swoop),.22*t)
    for i,k in enumerate([9,0,1,5]):
        side=i-1.5
        f=O(-.33+.16*i,.68+.13*i)
        x=960+side*(410-78*gather+500*(1-f)+1190*swoop)
        y=459+31*sin(t*3.15+1.56*i)-173*gather+344*(1-f)-762*swoop
        size=(384-41*abs(side)+150*(1-f))*(1-.34*gather)
        if gather>.001:
            if i<2:wire(x,y+30,945,513,gather,gather*(1-swoop),30)
            else:wire(975,513,x,y+30,1-gather,gather*(1-swoop),30)
        bot(k,x,y,size,side*(.33+1.15*(1-f))+.14*sin(t*3.8+i),
            .13*cos(3.7*t+i),side*(.15+.85*(1-f))+.08*sin(3*t+i),1-swoop)
    plane('repo',960,534+164*(1-gather)-800*swoop,1.25,gather*(1-swoop),rx=.54*(1-gather))
    text('team',-.09,807,1.77)
    text('one',1.78,811,3.14)
    text('who',3.11,812,4.91)

def brand(t):
    enter=E(4.49,5.57)
    leave=E(5.98,6.76)
    d=678+142*(1-enter)-246*leave
    x=960-1540*leave
    logo(x,541,d,enter,1.21*(1-enter),reveal=.25+O(4.62,6.10))
    p=x+235*d/1232
    q=541+201*d/1232
    f=E(4.52,5.82)
    beacon(p-(1-f)*1470,q-297*sin(pi*f),d*(.125+.28*(1-f)),1-E(5.79,6.16))
    glow(p,q,468,468,.56*pulse(5.86,.14),green,.77)


def dashboard(t):
    enter=E(5.98,6.76)
    exit=E(8.10,8.87)
    room(-.5+enter+exit,.31*enter*(1-exit),.14*t)
    x=960+2040*(1-enter)
    y=513-1250*exit
    a=enter*(1-exit)
    s=1.42+.115*E(6.43,8.41)
    angle=-.42*(1-enter)+.056*sin(2*t)
    text('branches',6.42,180,8.44,659)
    text('plans',7.37,180,8.54,1277)
    plane('tsbackmap',x,y,s,a,0,angle)
    r.get('tsmap')[0].use()
    draw(crop_map,x,y,1128*s,325*s,rot(0,angle),opacity=a)
    for i in range(4):
        v=E(6.42+.14*i,7.68+.15*i)
        xx=-388+576*v
        yy=-59+60*i-10*cos(pi*i)*pulse(6.83+.14*i,.21)
        if .01<v<.99:beacon(x+xx*s,y+yy*s,30,a)
        u=O(6.78+.12*i,7.58+.12*i)
        plane('tsplan'+str(i),960+(i-1.5)*420,875+242*(1-u)-1008*exit,
              1.02,u*a,rx=.46*(1-u),ry=(i-1.5)*.09)

def reserve(t):
    enter=E(8.13,8.89)
    leave=E(11.18,11.98)
    blocked=E(9.50,10.16)
    x=960-1977*leave
    y=600+1190*(1-enter)
    s=1.74+.08*blocked
    a=enter*(1-leave)
    tilt=.18*(1-enter)-.125+.18*blocked
    state='split' if t<9.86 else 'blocked' if t<11.03 else 'queue'
    room(.43+enter+leave,.18*a,.19*t)
    text('functions',8.35,162,9.92)
    text('busy',9.86,162,10.84)
    text('queueTitle',10.78,162,11.64,x)
    plane('tsbackqueue' if state=='queue' else 'tsbackscope',x,y,s,a,-.056,tilt,.025*(1-blocked))
    plane('ts'+state,x,y,s,a,-.056,tilt,.025*(1-blocked))
    v=E(9.89,10.34)*(1-E(10.96,11.03))
    plane('tsaction2',x-514,y+299,.84,v)
    cursor(x-400+830*(1-E(9.95,10.94)),y+303-204*(1-E(10.13,10.89)),
           pulse(11.04),E(9.89,10.34)*(1-E(11.09,11.34)))

def route(t):
    a=E(11.13,11.92)
    leave=E(13.36,14.10)
    x=1290+1317*(1-a)-255*E(12.56,13.31)
    y=542+22*cos(t*3)-1138*leave
    room(.19+a+.4*leave,.25*a*(1-leave),.28*t)
    left=401-710*E(12.56,13.37)
    text('or',11.62,450,13.30,left)
    text('next',11.83,567,13.36,left)
    plane('tsissues'+str(int(t>=13.03)),x,y,1.12+.21*E(12.56,13.34),a,-.08,-.26+.34*E(12,13.3),.03)
    cursor(x+155,y+153+346*(1-E(12.06,13.03)),pulse(13.03),E(11.78,12.34)*(1-leave))

def handoff(t):
    enter=E(13.41,14.12)
    leave=E(15.85,16.62)
    travel=E(14.40,15.57)
    text('hand',13.81,182,16.33)
    off=900*(1-enter)+1125*leave
    left,right=401-off,1519+off
    y=525+12*sin(t*3)
    wire(left+126,y,right-126,y,travel,enter*(1-leave),81)
    for i,x in enumerate([left,right]):
        side=i*2-1
        hit=pulse(15.58 if i else 14.4,.17)
        bot(i,x,y-42*hit,396+33*hit,side*(.48+.16*cos(3*t))+.21*sin(pi*travel),
            -.13+.13*sin(3*t+i),side*(.11+.23*hit))
        state=(1 if t<15.55 else 0) if i else (0 if t<14.45 else 2)
        plane('lease'+str(state),x,814,1.08+.10*hit,enter*(1-leave))
    plane('tscheckout',960,377-170*(1-enter)+83*leave,1.01,enter*(1-leave),ry=.19*sin(2*t))
    glow(right-118,y,485,485,.62*pulse(15.60,.16),green)

def test(t):
    enter=E(15.97,16.78)
    zoom=E(17.57,18.33)
    result=E(18.83,19.55)
    end=E(20.93,21.68)
    a=enter*(1-end)
    room(.44+zoom+.67*result,.31*a,.25*t)
    text('warn',16.35,149,17.94)
    text('together',17.92,130,19.29)
    for i in range(3):
        f=O(16.25+.14*i,16.98+.14*i)
        plane('tsguard'+str(i),1570+600*(1-f)+700*zoom,430+141*i,1.14,f*(1-zoom),ry=-.15)
    state=int(t>=19.04)+int(t>=20.52)
    x=960-285*(1-zoom)-327*result-1631*end
    y=593+1140*(1-enter)-52*result
    s=1.38+.20*zoom-.22*result
    turn=-.34+.41*E(16.11,17.37)-.11*zoom+.18*result
    plane('tsbackpair',x,y,s,a,-.038,turn)
    plane('tspair'+str(state),x,y,s,a,-.038,turn)
    press=pulse(19.04)+pulse(20.52)
    hover=E(17.97,18.35)*(1-E(18.98,19.04))+E(19.46,19.79)*(1-E(20.47,20.52))
    px=x+s*(-245+658*(1-E(17.48,18.71))-12*E(19.16,19.58))+hover*161
    py=y+s*(198-205*(1-E(17.51,18.60)))
    plane('tsaction'+str(int(t>=19.31)),x-s*(245+12*E(19.18,19.58)),y+193*s,
          (.68+.32*hover)*(1-.065*press),hover)
    cursor(px,py,press,E(17.75,18.11)*(1-E(20.54,20.78)))
    rx=1536+731*(1-result)+1160*end
    text('twice',19.06,349,20.60,rx,.92)
    text('bad',19.10,523,20.59,rx)
    text('short',19.35,686,20.58,rx)
    text('good',20.53,523,21.63,rx,1,.24)
    text('fixed',20.56,686,21.63,rx,1,.24)
    solid(7 if state<2 else 8,rx,213,207*result,.29*sin(t*3),.22+1.35*pulse(20.51,.10),-.15,a)
    glow(rx,510,800,812,.22*pulse(19.50,.37),(1.,.21,.08))

def close(t):
    a=E(26.14,27.11)
    d=607+160*(1-a)
    x=411+326*(1-a)
    logo(x,530,d,a,.83*(1-a),reveal=.31+O(26.14,27.77))
    u=E(26.12,27.27)
    pos=x+235*d/1232
    h=530+201*d/1232
    beacon(pos+1190*(1-u),h-267*sin(pi*u),d*(.124+.19*(1-u)),1-E(27.24,27.58))
    glow(pos,h,486,486,.63*pulse(27.31,.15),green,.71)
    text('ask1',26.75,308,32,1281,1,.48)
    text('ask2',27.21,435,32,1281,1,.54)
    text('ask3',27.89,569,32,1281,1,.45)
    text('beta',28.31,761,32,1281,1,.55)

def frame(t):
    r.t=t
    light=tween([(0,0),(6.01,0),(6.62,1),(11.24,1),(11.92,0),
                 (21.01,0),(21.63,1),(26.12,1),(26.75,0)])
    energy=sum(pulse(i,.29) for i in [.13,1.77,3.19,4.76,6.32,8.48,11.53,13.72,15.06,16.27,19.04,21.33,24.68,26.5])
    draw(sky,960,540,1920,1080,tm=t,daylight=light,energy=energy,
         sweep=.84*t,finale=.72*E(26.35,27.57))
    if t<5.27:open_team(t)
    if 4.49<=t<6.78:brand(t)
    if 5.98<=t<8.87:dashboard(t)
    if 8.13<=t<11.99:reserve(t)
    if 11.13<=t<14.11:route(t)
    if 13.41<=t<16.63:handoff(t)
    if 15.97<=t<21.69:test(t)
    if 21.01<=t<26.84:
        r.t=14.17+(t-21.01)*4.39/3.47 if t<24.48 else 18.56+(t-24.48)*2.16/2.36
        ensemble.review(r.t,'tsrequest')
        r.t=t
    if t>=26.12:close(t)
    plane('tslabel',231,81,1)

if __name__=='__main__':
    moves=[(0,.95),(1.32,2.15),(4.33,5.50),(5.98,6.76),(8.10,8.89),(11.13,11.98),
           (13.36,14.12),(14.4,15.57),(15.85,16.78),(18.83,19.55),(20.93,21.72),(24.48,25.1),(26.06,27.27)]
    proof=[.70,2.36,3.98,5.94,7.77,9.33,10.65,11.13,12.40,13.30,14.26,15.06,15.81,
           17.37,18.79,19.96,20.93,21.92,23.95,25.95,26.24,27.35,28.66,29.79]
    r.main(frame,moves,work,'RELAY-Teaser',proof,30)
