"""45-second Relay edit. Keyframes follow the dialogue, in seconds."""
from pathlib import Path
from math import sin,cos,pi
import render as r
import teaser
import ensemble
from render import E,O,pulse,tween,plane,title,solid,bot,glow,draw,rot,cursor
from ensemble import sky,room,logo,beacon,green,wire

work=Path('tmp/teaser45')

def remap(scene,sec,*args):
    # Reuse the original moves, resampling their geometry at the new shutter times.
    before=r.t
    r.t=sec
    scene(sec,*args)
    r.t=before

def chapter(key,start,y,end,x=960,s=1):
    title('w'+key,start,y,end,x,s,.58)

def map_scene(t):
    enter=E(4.55,5.64)
    leave=E(8.39,9.36)
    x=960+1990*(1-enter)
    y=517-1200*leave
    a=enter*(1-leave)
    s=1.40+.14*E(5.8,8.54)
    angle=-.36*(1-enter)+.018*sin(1.8*t)
    chapter('map',5.05,175,8.90)
    plane('tsbackmap',x,y,s,a,0,angle)
    r.get('tsmap')[0].use()
    draw(teaser.crop_map,x,y,1128*s,325*s,rot(0,angle),opacity=a)
    for i in range(4):
        f=E(5.55+.22*i,7.47+.21*i)
        dx=-388+576*f
        dy=-59+60*i-10*cos(pi*i)*pulse(6.24+.22*i,.38)
        if .01<f<.99:beacon(x+dx*s,y+dy*s,29,a)
        v=O(5.95+.24*i,6.87+.24*i)
        plane('tsplan'+str(i),960+(i-1.5)*420,900+220*(1-v)-1090*leave,
              1.03,v*a,rx=.46*(1-v),ry=(i-1.5)*.084)

def functions(t):
    enter=E(8.43,9.46)
    push=E(10.51,11.84)
    change=E(15.44,16.48)
    leave=E(18.99,20.03)
    x=960-2011*leave
    y=619+1133*(1-enter)+16*push-16*change
    s=1.65+.25*push-.18*change
    angle=-.14*(1-push)+.04*change
    a=enter*(1-leave)
    chapter('scope',8.90,151,11.65)
    chapter('split',11.65,145,15.91)
    chapter('busy',16.05,151,18.39)
    chapter('options',18.39,151,19.65,x)
    # The functions, and then the whole-file alternative, use the same screen position.
    if change<1:
        yy=y-1190*change
        plane('tsbackscope',x,yy,s,a*(1-change),0,angle)
        plane('tssplit',x,yy,s,a*(1-change),0,angle)
        for i in range(2):
            onset=11.72+i*1.47
            u=O(onset,onset+.64)
            px=x+(-196+392*i)*s
            py=yy-24*s
            plane('wfn'+str(i),px,py,1.14+.045*pulse(onset+.42,.25),u*(1-change))
    if change>.001:
        q=t>=18.99
        yy=y+1170*(1-change)
        plane('tsbackqueue' if q else 'tsbackscope',x,yy,s,a*change,0,angle)
        plane('tsqueue' if q else 'tsblocked',x,yy,s,a*change,0,angle)
        v=E(17.09,17.66)*(1-E(18.91,18.99))
        plane('wbutton0',x-479,yy+284,.97,v)
        cursor(x-389+915*(1-E(17.10,18.72)),yy+294-295*(1-E(17.35,18.66)),
               pulse(18.99),E(16.96,17.45)*(1-E(19.03,19.41)))

def assignment(t):
    a=E(19.04,20.03)
    leave=E(21.84,22.88)
    x=1287+1350*(1-a)-194*E(20.53,21.49)
    y=541+11*cos(t*2)-1210*leave
    left=403-801*E(20.89,21.75)
    chapter('route',19.44,447,21.66,left)
    chapter('another',19.83,558,21.76,left)
    plane('tsissues'+str(int(t>=21.12)),x,y,1.11+.20*E(20.53,21.55),a,-.05,-.22+.28*E(20,21.2),.018)
    cursor(x+125,y+142+340*(1-E(20.06,21.12)),pulse(21.12),E(19.98,20.61)*(1-E(21.2,21.65)))

def combined(t):
    enter=E(25.00,26.02)
    reveal=E(27.44,28.61)
    push=E(30.60,31.70)
    result=E(31.91,32.80)
    leave=E(34.29,35.22)
    # Pull the same pair of edits forward, first alone and then together.
    chapter('clean',25.53,151,27.15)
    chapter('risk',27.15,151,28.38)
    chapter('flag',28.36,158,31.48)
    chapter('test',31.33,138,32.42)
    for i in range(2):
        side=i*2-1
        xx=960+side*(412+593*(1-enter))
        y=558+14*cos(t*2+i)-1110*reveal
        plane('tscode'+str(i),xx,y,1.22,enter*(1-reveal),-.04,side*.19,side*.033)
        bot(i,xx,y-207,231,side*.41+.12*sin(3*t),.06,.09*side,enter*(1-reveal))
    plane('wpass',960,829-1000*reveal,1.07,enter*(1-reveal))
    x=960-331*result-1670*leave
    y=592+1180*(1-reveal)-46*result
    s=1.49+.08*push-.21*result
    angle=-.18+.23*E(27.81,29.22)+.06*result
    a=reveal*(1-leave)
    step=int(t>=32.06)+int(t>=33.94)
    plane('tsbackpair',x,y,s,a,-.014,angle)
    plane('tspair'+str(step),x,y,s,a,-.014,angle)
    for i in range(2):
        show=E(28.62+i*.61,29.11+i*.61)*(1-E(30.56,31.31))
        plane('wdiscount'+str(i),x+(i*2-1)*196*s,y-52*s,1.03,show)
    v=E(30.77,31.32)*(1-E(31.98,32.06))+E(32.63,33.14)*(1-E(33.87,33.94))
    bx=x-s*(245+12*E(32.12,32.65))
    by=y+193*s
    plane('wbutton'+str(1+int(t>=32.14)),bx,by,1-.10*pulse(32.06)-.1*pulse(33.94),v)
    cursor(bx+157+885*(1-E(30.73,31.96)),by+12-291*(1-E(30.83,31.93)),
           pulse(32.06)+pulse(33.94),E(30.6,31.17)*(1-E(33.96,34.28)))
    rx=1532+741*(1-result)+1160*leave
    teaser.text('twice',32.08,354,34.03,rx,.93)
    teaser.text('bad',32.14,525,34.02,rx)
    teaser.text('short',32.37,691,34.02,rx)
    teaser.text('good',33.96,525,35.21,rx,1,.31)
    teaser.text('fixed',34.04,691,35.21,rx,1,.30)
    solid(7 if step<2 else 8,rx,209,222*result,.23*sin(t*2),.21+1.35*pulse(33.94,.12),-.15,a)

def frame(t):
    r.t=t
    light=tween([(0,0),(4.64,0),(5.51,1),(19.14,1),(19.92,0),
                 (34.47,0),(35.15,1),(40.41,1),(41.34,0)])
    energy=sum(pulse(i,.34) for i in [.4,1.8,4.99,8.87,15.90,19.45,22.32,24.13,25.44,27.99,32.27,34.73,38.89,40.91])
    draw(sky,960,540,1920,1080,tm=.76*t,daylight=light,energy=.67*energy,
         sweep=.65*t,finale=.82*E(40.60,42.29))
    if t<5.4:remap(teaser.open_team,t*.98)
    if 4.55<=t<9.37:map_scene(t)
    if 8.43<=t<20.04:functions(t)
    if 19.04<=t<22.89:assignment(t)
    if 21.84<=t<26.04:remap(teaser.handoff,13.41+(t-21.84)*3.21/4.2)
    if 25.00<=t<35.23:combined(t)
    if 34.39<=t<41.17:
        sec=14.17+(t-34.39)*4.39/4.31 if t<38.70 else 18.56+(t-38.70)*2.16/2.47
        remap(ensemble.review,sec,'tsrequest')
    if t>=40.32:remap(teaser.close,26.14+(t-40.32)*.855)
    plane('tslabel',231,81,1)

if __name__=='__main__':
    moves=[(0,.94),(1.36,2.23),(4.42,5.60),(8.40,9.42),(15.44,16.48),
           (18.99,20.03),(21.84,22.87),(23.30,24.63),(25.00,26.02),(27.44,28.61),
           (31.91,32.80),(34.29,35.22),(38.68,39.38),(40.32,41.73)]
    proof=[.92,3.75,5.94,7.78,10.22,12.80,14.84,17.35,18.80,20.53,21.58,23.11,
           24.83,26.76,29.91,31.94,33.43,34.34,36.0,38.29,39.97,40.48,42.46,44.72]
    r.main(frame,moves,work,'RELAY-Teaser-45s',proof,45)
