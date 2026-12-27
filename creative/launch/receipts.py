"""One order. Two emails. A 55-second alternative to the first flagship film."""
from math import pi,sin,cos
from pathlib import Path
import sys
from PIL import Image
import flagship as f
from flagship import c,r
from render import bot,cursor,draw,glow,plane,solid,title,E,O

work=Path('tmp/receipts')
work.mkdir(exist_ok=True,parents=True)
name='RELAY-One-Order-55s'
short='short' in sys.argv
if short:
    work=Path('tmp/order51')
    work.mkdir(exist_ok=True,parents=True)
    name='RELAY-One-Order-51s'

def messenger(t):
    # The person has to carry the same message between two isolated sessions.
    enter=E(3.89,4.9)
    leave=E(7.33,8.08)
    hand=E(5.72,7.06)
    title('rcme',3.98,492,4.88)
    title('rctabs',4.76,133,7.76)
    for i,k in enumerate([0,5]):
        sign=2*i-1
        x=960+sign*(426+759*(1-enter)+1820*leave)-47*sin(pi*hand)
        y=550+11*sin(3*t+i)
        plane('rcChat'+str(i),x,y,1.05,enter,-.049,sign*.12,sign*.014)
        bot(k,x+202,y-187,199*enter,sign*.41+.13*sin(4*t+i),.08*cos(t*4),sign*.14,enter)
    v=E(5.4,5.77)*(1-leave)
    x=534+852*hand-47*sin(pi*hand)+1840*leave
    y=675-156*sin(pi*hand)
    plane('rcMessage',x,y,1.05+.16*sin(pi*hand),v,.22*sin(pi*hand),.14*(2*hand-1))
    cursor(x+184+367*(1-E(4.57,5.45)),y+10+198*(1-E(4.57,5.45)),
           r.pulse(5.57)+r.pulse(7.1),.78*enter*(1-leave),-.24*sin(pi*hand))
    title('rccopy',5.29,909,6.34,536)
    title('rcpaste',6.41,909,7.75,1384)

def inbox(t):
    # The two independent changes pivot out to reveal the customer's inbox.
    enter=E(31.03,31.78)
    turn=E(33.2,34.03)
    out=E(35.28,35.97)
    title('rcsending',31.37,140,33.69)
    for i,k in enumerate([0,9]):
        side=2*i-1
        v=O(31.15+.36*i,32.04+.36*i)
        x=960+side*(419+872*(1-v)+1190*turn)
        y=674+17*cos(t*3+i)-97*turn
        plane('rcSendBy'+str(i),x,y,1.093,enter*v,-.077,.15*side+side*.81*turn,.025*side)
        bot(k,x,y-271,284*v,side*(.3+.91*turn)+.12*cos(3*t),.1*sin(4*t),side*.11,enter*v)
    x=960-2034*out
    title('rcorder',33.74,154,35.78,x-308)
    title('rctwo',34.62,154,35.78,x+290)
    # A second notification pushes the first down. Both keep the same order number.
    second=O(34.52,35.04)
    for i in range(2):
        a=second if i else O(33.64,34.2)
        y=449+277*second*(1-i)-76*(1-a)
        plane('rcMail'+str(i),x,y,1.17+.07*(1-a),a,.8*(1-a),.13-.15*second,.014*(1-second))
    solid(12,x+806,583,153*second,.12,pi*(1-second)+.26*sin(t*4),-.08,second)

def frame(t):
    if short:
        # The original four-agent turn leads directly into the logo.
        if t<5.91:
            f.frame(t)
            return
        t+=4
    if 9.91<=t<30.9:
        f.frame(t-4)
        return
    r.t=t
    day=r.tween([(0,0),(9.03,0),(9.55,1),(31.18,1),(31.72,0),
                 (35.37,0),(35.86,1),(43.75,1),(44.32,0),(47.09,0),(47.53,1),
                 (50.47,1),(51.03,0)])
    heat=E(32.25,34.87)*(1-E(35.28,35.95))
    draw(c.back,960,540,1920,1080,tm=t-4*E(3.6,9.8)*(1-E(31,35)),day=day,heat=heat,drive=t*.27,
         speed=0,ending=E(50.66,52.39))
    if t<4.21: f.opening(t)
    if 3.89<t<8.09: messenger(t)
    if 7.71<t<9.83:
        r.t=t-2
        c.identity(r.t)
    if 9.03<t<9.91:
        r.t=t-4
        f.dashboard(r.t)
    if 30.9<=t<31.73:
        r.t=t-1.78+.17*E(30.48,31.51)
        c.issue(r.t)
    r.t=t
    if 31.02<t<35.98: inbox(t)
    if 35.18<t<41.41: f.compare(t,'rc')
    if 40.61<t<47.63: f.review(t,'rc')
    if 46.93<t<51.2: f.github(t,'rc')
    if t>=50.26:
        r.t=t-15.1
        c.endcard(r.t)

moves=[(s-.25,s+.25) for s in [.35,1.86,3.93,4.47,6.4,7.8,9.38,12.16,14.65,
                              19.7,23.96,25.67,26.79,28.17,31.4,33.66,34.72,35.63,
                              40.98,44.06,47.29,50.78,51.68]]
proof=[1.14,3.49,4.36,5.24,5.79,6.23,7.23,8.64,10.86,15.65,18.84,22.22,
       26.66,30.58,32.74,34.38,35.23,37.54,40.24,43.07,45.88,46.8,50.26,54.78]

def poster(t):
    r.t=t
    draw(c.back,960,540,1920,1080,tm=1.9,day=0,heat=0,drive=.27,speed=0,ending=.16)
    glow(470,520,2060,1620,.84,(.017,.033,.068))
    c.en.logo(1735,160,187)
    plane('rccover',445,391)
    plane('rccover2',451,548)
    plane('rccover3',458,721)
    for i,k in enumerate([0,9]):
        bot(k,1136+338*i,324+38*i,282,(2*i-1)*.31,.07,(2*i-1)*.13)
        plane('rcMail'+str(i),1356+53*i,606+182*i,.718,1,-.1,-.15,.018*(2*i-1))

if short:
    moves=f.moves[:4]+[(a-4,b-4) for a,b in moves if a>=10]
    proof=proof[:2]+[3.8,3.94,4.12,4.36,4.7]+[t-4 for t in proof[7:]]

if __name__=='__main__':
    if 'cover' in sys.argv:
        pixels=r.photograph(.73,poster,[(3,4)])
        Image.frombytes('RGBA',r.final.size,pixels).convert('RGB').save(
            r.delivery/(name+'-Cover.jpg'),quality=96,subsampling=0)
    else:
        r.main(frame,moves,work,name,proof,51 if short else 55)
