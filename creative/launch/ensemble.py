"""Relay | In Control. Coordinates are in design pixels and timing in seconds."""
from math import sin, cos, pi, exp
import sys
from pathlib import Path
from PIL import Image
import render as r
from render import plane, bot, draw, glow, cursor, solid, E, O, pulse, title, tween, rot

work = Path('tmp/ensemble')
extended = 'extended' in sys.argv
sky = r.program((r.root/'signal.frag').read_text())
circuit = r.program((r.root/'route.frag').read_text())
identity = r.program((r.root/'brand.frag').read_text())
brand = Image.open(work/'brand.png').convert('RGBA')
assert brand.size == (2048,2048)
art = r.ctx.texture(brand.size,4,brand.tobytes())
art.build_mipmaps()
green = (.21,1.,.49)
mint = (.28,.99,.75)
dark = (.04,.10,.14)


def logo(x,y,h,amount=1,angle=0,icon=False,reveal=1.12):
    art.use()
    ratio = 666/912 if icon else 1090/1232
    draw(identity,x,y,h*ratio,h,rot(0,angle,0),opacity=amount,
         icon=float(icon),reveal=reveal)


def beacon(x,y,d,alpha=1):
    glow(x,y,3.9*d,3.9*d,.42*alpha,green)
    solid(6,x,y,d,a=alpha)


def wire(x1,y1,x2,y2,f,alpha=1,size=40):
    """A run of cable with a light that follows its rounded bend."""
    w=(x2-x1)/.88
    h=max(abs(y2-y1)*1.55,w/3.2)
    draw(circuit,(x1+x2)/2,(y1+y2)/2,w,h,opacity=alpha,journey=f,
         bend=(y2-y1)/h,tint=mint)
    v=r.clamp((f-.25)*2)
    beacon(x1+f*(x2-x1),y1+v*v*(3-2*v)*(y2-y1),size,alpha)


def room(z,amount,turn):
    # Layers pass the lens independently. Clear the middle for the typography.
    for i in range(18):
        d=2.9-(i//6)*.85+sin(i*8.3)*.21-z
        if d<.16:continue
        a=turn+i*2.4
        x=960+1550*cos(a)/d
        y=540+1080*sin(a)/d
        if abs(x-960)>1150+430/d or abs(y-540)>675+300/d:continue
        crop=r.clamp((abs(x-960)-510)/415)
        plane('bg'+str(i%5),x,y,.94/d,amount*(.13+.87*crop),
              -.35*sin(a),-.45*cos(a),.16*sin(1.2*a),2.55)


def opening(t):
    meet=E(1.15,1.92)
    sweep=E(2.54,3.33)
    room(.34+meet*.4+sweep,.34*(1-sweep),.17*t)
    # Each agent stays in its lane as the paths converge on a single repository.
    if meet>.005:
        draw(circuit,960-1710*sweep,412,335,80,rot(0,0,pi/2),
             opacity=meet,journey=meet,bend=0,tint=mint)
        beacon(960-1710*sweep,285+246*meet,34,meet)
    for i,kind in enumerate([0,5,1]):
        sign=i-1
        enter=O(-.25+i*.135,.67+i*.11)
        x=960+sign*(490-111*meet+380*(1-enter))-sweep*1710
        y=462+19*sin(t*4+i)-meet*207+(1-enter)*132
        size=(375+54*(i==1)+156*(1-enter))*(1-.445*meet)
        if meet>.02 and sign==-1:wire(x+34,y+47,893-sweep*1710,521,meet,meet,34)
        if meet>.02 and sign==1:wire(1027-sweep*1710,521,x-34,y+47,1-meet,meet,34)
        if i==1:glow(x,y,size*2.34,size*2,.22,mint)
        bot(kind,x,y,size,sign*(.28+.62*(1-enter))+.13*sin(t*4+i),
            .15*sin(t*3.7+i),sign*(.11+.68*(1-enter))+.055*sin(4*t+i))
    title('trio',-.1,823,1.54)
    plane('repo',960-sweep*1710,588+136*(1-meet),1.19,meet,rx=.54*(1-meet))
    title('github',1.46,828,2.98,960-1570*sweep)


def reservations(t):
    enter=E(2.54,3.38)
    push=E(4.60,5.47)
    leave=E(5.57,6.25)
    room(-.52+enter+push*.6,.31*enter*(1-leave),.62+t*.23)
    left=405-923*push
    title('claim',3.36,453,5.36,left,.94)
    title('early',3.85,568,5.44,left,.94)
    x=1340+1430*(1-enter)-372*push
    y=545-28*push-1220*leave
    scale=1.01+.32*push
    plane('reservations'+str(sum(t>=v for v in [4.04,4.53,5.07])),
          x,y,scale,1,-.105*(1-push),-.36+.465*push,.054*(1-push))
    # Small dimensional brand plate above the chapter text.
    plane('housing',left,295,.90,enter)
    logo(left,295,103,enter,icon=True)
    a=E(3.01,3.39)*(1-E(3.91,4.30))
    cursor(1830-168*E(3.04,3.5),580-180*E(3.04,3.5),pulse(3.51),a,.03)


def handoff(t):
    enter=E(5.63,6.29)
    leave=E(8.84,9.59)
    transfer=E(7.51,8.55)
    title('busy',5.79,185,6.99)
    title('handoff',6.94,177,9.20)
    offset=960*(1-enter)+1122*leave
    left,right=404-offset,1516+offset
    y=528+14*sin(t*3.)
    wire(left+126,y,right-126,y,transfer,enter*(1-leave),76)
    for i,x in enumerate([left,right]):
        direction=i*2-1
        catch=pulse(8.55,.19) if i else pulse(7.53,.21)
        bot(i,x,y-45*catch,378+28*catch,direction*(.45+.19*cos(3.*t))+.26*sin(transfer*pi),
            -.12+.14*sin(3.74*t+i),direction*(.13+.24*catch))
        if i==0: state=0 if t<7.61 else 2
        else: state=3 if t<6.54 else (1 if t<8.53 else 0)
        plane('lease'+str(state),x,799,1+.085*catch,enter*(1-leave))
    cursor(right+96,998-201*E(6.07,6.54),pulse(6.54),E(6.01,6.35)*(1-E(6.57,6.91)))
    # The same file, only one active owner at a time.
    plane('pricing',960,394-88*(1-enter)+62*leave,.98,enter*(1-leave),ry=.14*sin(2*t))
    if t>8.52:
        glow(right-125,y,460,460,.68*pulse(8.58,.11),green)


def decision(sec):
    # Continue the cursor motion out of Compare fixes and into the choice.
    prev=r.t
    r.t=sec
    enter=E(12.98,13.83)
    choose=E(15.45,16.16)
    leave=E(16.59,17.41)
    active=sec>=15.52
    title('choose',13.43,138,16.96)
    for i in [1,0]:
        side=2*i-1
        s=1.01+.08*enter-side*.135*choose+.13*leave
        x=960+side*(405+464*(1-enter))+74*choose
        y=591+13*sin(sec*3+i)+627*(1-enter)-1336*leave
        yaw=side*(.27+.33*(1-enter)-.16*choose)+.07*sin(3*sec)
        a=enter*(1-.38*i*choose)*(1-leave)
        if not i:glow(x,y,1370,1300,.37*choose*a,green)
        plane('pick'+str(i)+str(int(active)),x,y,s,a,-.052,yaw,side*.027)
        bot(i,x,y-54*s-33*choose*(1-i)+12*sin(4*sec),s*(266+32*(1-i)*choose),
            side*(.38-.39*choose)+.24*sin(sec*3),.14*cos(4*sec)+.33*i*choose,
            side*(.13+.20*(1-enter)+.065*sin(3*sec)),a)
    x=tween([(12.95,1303),(13.71,1482),(14.36,1378),(15.52,655),(16.32,848)])
    y=tween([(12.95,813),(13.70,894),(14.37,828),(15.52,840),(16.26,868)])
    cursor(x,y-1250*leave,pulse(12.96)+pulse(15.52),1-leave)
    link=O(15.53,16.46)*(1-leave)
    solid(2,1040,507-1120*leave,221*link,.54+.22*sin(5*sec),.15,.31,link,.46+.74*(1-link))
    r.t=prev


def collision(t,sec):
    arrive=E(8.91,9.78)
    leave=E(11.46,12.18)
    room(-.44+arrive*.88+leave,.35*arrive*(1-leave),.24*t)
    title('match',9.48,155,11.64)
    for i in range(2 if leave<1 else 0):
        side=i*2-1
        x=960+side*(435+340*(1-arrive)+1440*leave)
        y=593+12*sin(t*3+i)+777*(1-arrive)
        s=.87+.15*arrive+.33*leave
        turn=side*(.24+.34*(1-arrive))+.14*sin(t*2.1)
        roll=side*(.04+.13*(1-arrive))
        plane('code'+str(i),x,y,s,arrive,-.092,turn,roll)
        plane('name'+str(i),x,y-258*s,s,arrive,ry=turn)
        plane('edit'+str(i),x,y+45*s,s,arrive,-.092,turn,roll,
              crop=O(10.06+i*.06,10.99))
        plane('off',x,y+204*s,1.14*O(10.55+i*.27,10.97+i*.27),arrive)
    focus=E(11.48,12.19)
    end=E(14.09,14.91)
    x=960-128*E(12.32,13.66)
    y=611+758*(1-focus)-102*E(12.47,13.48)-1100*end
    room(-1.4+1.9*focus+end,focus*.69*(1-end),.23*t)
    if t>=11.45:
        r.t=sec
        away=E(12.96,13.47) if extended else 0
        plane('conflict'+str(int(t>=12.96 and not extended)),x,y-633*away,1.09+.19*E(12.66,13.55),
              focus*(1-away),-.20+.18*focus,-.44+.61*E(11.69,13.59),-.053+.071*focus)
        title('overlap',11.63,135,13.20 if extended else 13.34)
        r.t=t
        if extended and sec>=12.96:
            decision(sec)
            return
        px=tween([(11.99,1740),(12.95,1303),(13.35,1350),(14.04,1306)])
        py=tween([(11.99,1040),(12.95,813),(13.35,778),(14.04,755)])
        cursor(px,py-1100*end,pulse(12.96)+pulse(14.03),E(12.08,12.57)*(1-end))
        link=O(12.94,13.6)*(1-end)
        solid(2,1678,303-552*end,199*link,.58+.15*sin(5*t),.17,.31,link,.46+.74*(1-link))


def review(t,request='request'):
    enter=E(14.17,14.94)
    end=E(18.56,19.13)
    push=E(15.58,16.7)
    room(-.24+enter+end,.34*enter*(1-E(19.91,20.58)),.27*t)
    title('review',14.57,119,16.34)
    x=960-2120*end
    y=659+1171*(1-enter)-58*push
    s=1.08+.16*push
    angle=-.27+.32*push
    plane('issue',x,y-321*s,s,enter,-.04,angle,-.015)
    state=int(t>=16.44)+int(t>=17.51)
    plane('review'+str(state),x,y+19*s,s,enter,-.04,angle,.009)
    cursor(1740-272*E(17.51,18.55)-end*2120,1036-212*E(17.51,18.55),
           pulse(18.56),E(17.34,17.92)*(1-end))
    if t>18.27:
        clear=E(20.02,20.72)
        x=1320+(1-end)*1143+clear*1330
        y=548+18*cos(t*3)
        sent=t>=20.02
        plane(request+str(int(sent)),x,y,1.066,end,-.091,-.17,.016)
        plane('note',x-16,y+37,1.066,end,-.091,-.17,.016,crop=E(18.74,19.63))
        cursor(x+190,y+318-141*E(19.3,19.97),pulse(20.03),end*(1-clear))
        title('decision',18.95,461,20.49,410-672*clear)
        title('ship',19.04,580,20.53,410-672*clear)


def close(t):
    settle=E(20.16,21.27)
    reveal=E(20.17,21.29)
    lock=E(20.94,21.82)
    x=960-522*lock
    height=784-238*lock
    y=538
    logo(x,y,height,settle,.69*(1-settle),reveal=.12+reveal)
    # Land the travelling light on the green node of the supplied logo.
    px=x+235*height/1232
    py=y+201*height/1232
    f=E(20.10,20.99)
    beacon(px+(1-f)*972,py-180*sin(f*pi),height*(.123+.26*(1-f)),1-E(20.98,21.4))
    halo=pulse(21.015,.18)
    glow(px,py,430,430,.32*halo,green)
    glow(px,py,395,395,.43*halo,green,.79)
    title('run',21.36,343,30,1296,.99,.60)
    title('control',22.86,451,30,1296,.99,.64)
    plane('qr',1296,689,1.04,E(21.25,21.86))
    plane('demo',1296,874,1.09,E(21.47,21.90))


def clock(sec):
    if not extended:return sec
    if sec<=12.96:return sec
    if sec<16.50:return 12.96+(sec-12.96)*1.04/3.54
    if sec<20.01:return sec-2.50
    if sec<21.71:return 17.51+(sec-20.01)*1.05/1.70
    if sec<22.78:return sec-3.15
    if sec<24.02:return 19.63+(sec-22.78)*.39/1.24
    return sec-4


def frame(real):
    sec=clock(real)
    r.t=sec
    light=tween([(0,0),(2.58,0),(3.37,1),(5.62,1),(6.19,0),
                 (8.98,0),(9.54,1),(11.49,1),(12.03,0),(14.23,0),
                 (14.82,1),(19.99,1),(20.67,0)])
    rush=sum(pulse(k,.32) for k in (1.55,2.96,5.95,8.01,9.31,11.82,14.51,18.65,20.51))
    if extended:rush+=.81*sum(exp(-((real-t)/.31)**2) for t in [13.32,15.61])
    draw(sky,960,540,1920,1080,tm=real,daylight=light,energy=rush,
         sweep=real*.83,finale=E(20.38,21.69))
    if sec<3.34: opening(sec)
    if 2.54<=sec<6.26: reservations(sec)
    if 5.63<=sec<9.60: handoff(sec)
    if 8.91<=sec<14.93: collision(sec,real)
    if 14.17<=sec<20.75: review(sec)
    if sec>=20.10: close(sec)


if __name__=='__main__':
    moves=[(0,.67),(1.13,2.0),(2.55,3.32),(4.59,5.49),(5.57,6.3),(7.48,8.58),
           (8.83,9.77),(11.43,12.18),(14.07,14.93),(18.36,19.1),(20.02,21.86)]
    proof=[.2,.97,1.93,2.52,3.6,4.35,5.41,6.36,7.47,8.1,8.76,9.97,11.28,12.34,
           13.74,15.2,16.66,18.30,19.63,20.10,20.96,21.9,23.4,24.77]
    if extended:
        moves=moves[:8]+[(12.94,13.84),(14.41,15.69),(16.56,17.43),(21.60,22.32),(24.02,25.86)]
        proof=proof[:5]+[11.19,12.48,12.96,13.22,13.56,13.86,14.37,14.98,15.52,
                         15.93,16.49,16.95,17.91,20.63,21.49,22.75,24.11,25.17,27.92]
        r.main(frame,moves,Path('tmp/extended'),'Relay-In-Control-29s',proof,29)
    else:
        r.main(frame,moves,work,'Relay-In-Control',proof)
