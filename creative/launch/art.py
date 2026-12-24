"""Supersampled interface planes and typography for the Relay launch film."""
from pathlib import Path
from functools import lru_cache
from PIL import Image,ImageFont,ImageDraw,ImageFilter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from reportlab.graphics.barcode.qrencoder import QRCode,QRErrorCorrectLevel
import math
out=Path('tmp/film/art')
out.mkdir(parents=True,exist_ok=True)
S=2
ink='#15172e'
muted='#69718b'
purple='#6155f5'
line='#e0e3f2'
white='#ffffff'
blue='#1460e9'
gold='#ab5700'
for name,weights in [('inter',[550,650,720]),('jetbrains-mono',[550])]:
    f=TTFont(f'node_modules/@fontsource-variable/{name}/files/{name}-latin-wght-normal.woff2')
    f.flavor=None
    for w in weights:
        instantiateVariableFont(f,{'wght':w}).save(out/f'{name}{w}.ttf')
@lru_cache(None)
def font(size,w,mono):
    return ImageFont.truetype(str(out/(('jetbrains-mono' if mono else 'inter')+str(w)+'.ttf')),round(size*S))
def init(w,h):
    global im,d
    im=Image.new('RGBA',(round(w*S),round(h*S)))
    d=ImageDraw.Draw(im)
def rect(x,y,w,h,r,fill,stroke=None,b=1):
    d.rounded_rectangle(tuple(round(t*S) for t in [x,y,x+w,y+h]),r*S,fill,stroke,round(b*S))
def path(pts,c,w=2,fill=False):
    a=[(round(x*S),round(y*S)) for x,y in pts]
    if fill:d.polygon(a,c)
    else:d.line(a,c,round(w*S),joint='curve')
def txt(x,y,t,size,w=550,c=ink,anchor='lm',mono=False,k=0):
    f=font(size,w,mono)
    if k:
        if anchor[0]=='m':x-=(sum(f.getlength(a) for a in t)/S+(len(t)-1)*k)/2
        for a in t:
            d.text((x*S,y*S),a,c,font=f,anchor='lm')
            x+=f.getlength(a)/S+k
    else:d.text((x*S,y*S),t,c,font=f,anchor=anchor)
def logo(x,y,z):
    rect(x,y,z,z,z*.305,purple)
    for dx,dy in [(0,0),(6,5)]:
        path([(x+(a+dx)*z/36,y+(b+dy)*z/36) for a,b in [(7,22),(16,9),(23,9),(14,22)]],white,fill=True)
def save(name,shadow=False):
    a=im
    if shadow:
        a=Image.new('RGBA', (im.width+160*S,im.height+160*S))
        for dy,blur,level in [(23,26,56),(6,5,25)]:
            m=im.getchannel('A')
            mask=Image.new('L',a.size)
            mask.paste(m,(80*S,(80+dy)*S))
            m=mask.filter(ImageFilter.GaussianBlur(blur*S)).point(lambda n:n*level//255)
            s=Image.new('RGBA',a.size,'#191455')
            s.putalpha(m)
            a.alpha_composite(s)
        a.alpha_composite(im,(80*S,80*S))
    a.save(out/(name+'.png'),compress_level=1)
def typeplane(name,t,size,w=650,c=ink,k=-.055):
    width=math.ceil(sum(font(size,w,False).getlength(a)/S for a in t)+len(t)*size*k+size*.6)
    init(width,size*1.55)
    txt(width/2,size*.744,t,size,w,c,'mm',False,size*k)
    save(name)
for a in [
 ('intro','Two coding agents.',108),('two','Two different files.',100),('same','The exact same fix.',110),
 ('git','Git sees',90,550),('clean','a clean merge.',118),
 ('wait','Next run.',102),('zero','0',354,650,purple),('dup','duplicate lines',87),
 ('relay','Relay',152,720),('more','Run more agents.',79,550),('once','Do the work once.',79,650,purple),
 ('try','Scan to try Relay',32,650,ink,-.035),('linked','Files linked',76,650,white),
 ]:
    typeplane(*a)
def dots(x,y):
    for i,c in enumerate(['#ff716c','#ffbd44','#2ecc91']): rect(x+24*i,y,14,14,7,c)
def agent(x,y,i,size=32):
    col=[blue,gold][i]
    rect(x,y,size,size,size*.33,['#2975ff','#ffb31f'][i])
    rect(x+size*.14,y+size*.22,size*.72,size*.51,size*.2,'#171730')
    for u in [.35,.59]:rect(x+u*size,y+size*.35,size*.085,size*.22,2,white)
    txt(x+size+12,y+size*.48,['Blue','Gold'][i],size*.73,650)
def button(x,y,w,t):
    rect(x,y,w,70,17,purple)
    txt(x+w/2,y+34,t,27,650,white,'mm')
def tick(x,y,color,scale=1):
    path([(x+a*scale,y+b*scale) for a,b in [(0,10),(7,17),(23,0)]],color,3*scale)
for i,name in enumerate(['cart.ts','checkout.ts']):
    col=[blue,gold][i]
    init(780,384)
    rect(0,0,780,384,32,'#11162e','#5d6587',2)
    dots(32,34)
    txt(390,41,name,32,550,white,'mm',True)
    path([(0,83),(780,83)],'#363d59')
    for j,t in enumerate(['export function '+['cart','checkout'][i]+'() {','  let total = subtotal','', '  return total','}']):
        txt(35,133+j*52,str(j+1),25,550,'#7681a4','lm',True)
        txt(93,133+j*52,t,30,550,['#9dbbff','#c1cae5',white,'#ccafff','#9dbbff'][j],'lm',True)
    save('code'+str(i),True)
    init(776,54)
    rect(0,0,776,54,0,'#11403b')
    txt(30,26,'+',27,550,'#73ffc3','lm',True)
    txt(93,26,'  total -= discount',32,550,'#87ffcc','lm',True)
    save('edit'+str(i))
    init(282,74)
    rect(0,0,282,74,37,white)
    agent(20,14,i,46)
    txt(245,36,'#'+str(241+i),24,550,muted,'rm',True)
    save('name'+str(i),True)
    init(465,110)
    rect(0,0,465,110,28,white)
    rect(26,23,64,64,12,['#3478fa','#ffad15'][i])
    txt(58,56,'TS',25,720,white,'mm')
    txt(117,54,name,37,550,ink,'lm',True)
    save('file'+str(i),True)
init(656,118)
rect(0,0,656,118,59,white)
rect(29,24,70,70,35,'#11b47c')
tick(46,45,white,1.5)
txt(130,57,'No merge conflicts',48,650,ink,k=-1.7)
save('noconflict',True)
init(1280,776)
rect(0,0,1280,776,34,'#f8f9fc',white,4)
rect(2,2,276,772,31,white)
logo(34,42,52)
txt(103,67,'Relay',39,720,k=-2)
for i,t in enumerate(['Overview','Pull requests','Conflicts','File leases','Agents','Activity log']):
    y=171+i*68
    if i==2:rect(16,y-30,241,60,14,'#eeedff')
    c=purple if i==2 else muted
    if i in [1,2,4]:
        path([(47,y+8),(61,y-8),(71,y-8)],c,2)
        for x,b in [(47,8),(71,-8)]:rect(x-5,y+b-5,10,10,5,white,c,2)
    else:
        for n in range(4):rect(45+n%2*13,y-11+n//2*13,9,9,2,None,c,2)
    txt(90,y,t,22,550,c)
txt(332,61,'acme   /   storefront',23,550,muted)
path([(278,113),(1276,113)],line)
txt(330,184,'Conflicts',52,720,k=-2.5)
rect(330,247,895,470,21,white,line,2)
txt(366,297,'Competing fixes',29,650)
rect(962,270,218,54,27,'#fff1d9')
txt(1071,296,'Duplicate',27,650,'#a94c00','mm')
txt(365,381,'Both fixes apply the same discount.',38,650,k=-1.35)
for i in range(2):
    x=364+421*i
    rect(x,440,397,140,18,white,line,2)
    agent(x+23,462,i,37)
    txt(x+362,480,'#'+str(241+i),24,550,muted,'rm',True)
    txt(x+24,536,['src/cart.ts','src/checkout.ts'][i],25,550,ink,'lm',True)
button(888,612,302,'Compare fixes')
save('dash',True)
for st in [0,1,2]:
    init(948,780)
    rect(0,0,948,780,36,white,line,2)
    logo(50,45,48)
    txt(118,69,'Relay',34,720,k=-1.4)
    txt(244,69,'/    Compare fixes',29,550,muted)
    txt(50,161,'Which change should lead?',50,650,k=-2.1)
    for i in range(2):
        selected=i==(1 if st==0 else 0)
        y=223+166*i
        rect(47,y,854,145,22,'#f3f2ff' if selected else white,purple if selected else line,3)
        agent(82,y+22,i,46)
        txt(83,y+101,['#241   Apply cart discount','#242   Discount at checkout'][i],30,650,k=-.95)
        txt(860,y+45,'Keep working' if selected else 'Pause retries',27,650,purple if selected else muted,'rm')
    rect(58,573,36,36,9,purple if st==2 else white,purple if st==2 else muted,3)
    if st==2:tick(65,582,white)
    txt(114,590,'Prevent this file pair from racing again',30,550,k=-.7)
    button(48,656,852,['Pause #241','Pause #242','Pause #242 and link files'][st])
    save('compare'+str(st),True)
for i,(label,sub,col) in enumerate([('Reserved','cart.ts',blue),('Waiting','checkout.ts',gold),('Files linked','cart.ts  +  checkout.ts',purple)]):
    init(562,145)
    rect(0,0,562,145,30,white)
    if i<2:agent(36,25,i,50)
    else:logo(36,25,52)
    txt(523,50,label,34,650,col,'rm')
    txt(38,106,sub,27,550,muted,'lm',True)
    save('status'+str(i),True)
for i in range(5):
    init(680,418)
    dark=i%2==0
    rect(0,0,680,418,26,'#141b39' if dark else white,'#cdd3f0',1)
    dots(30,29)
    txt(340,38,['Terminal','File leases','Changes','Pull requests','Build log'][i],22,550,white if dark else muted,'mm')
    for j in range(6):
        y=92+j*50
        if dark:
            txt(26,y,str(j+1),20,550,'#6984ac','lm',True)
            for z,c in enumerate(['#988aff','#81d3fb','#46e3b9']):
                rect(73+z*149+(j%2)*35,y-6,70+((j+1)*43+z*61+i*23)%70,13,5,c)
        else:
            rect(38,y-10,20,20,8,[purple,blue,'#ec9d21','#2fccae'][j%4])
            txt(80,y,['Update checkout','Verify cart totals','Add a coupon','Refresh pricing','Fix issue #42','Review changes'][j],23)
            rect(510,y-14,120,32,14,['#cdf7e9','#ffebcc','#cdcafa'][j%3])
    save('bg'+str(i),True)
init(656,112)
rect(0,0,656,112,56,'#16132e','#6155f5',2)
logo(20,20,72)
txt(120,55,'Duplicate fix detected',48,650,white,k=-1.7)
save('found',True)
init(236,82)
rect(0,0,236,82,41,'#ffebef','#f8bac0',2)
txt(118,40,'- $10.00',37,650,'#c41e49','mm')
save('off',True)
qr=QRCode(None,QRErrorCorrectLevel.M)
qr.addData('https://relay-agent-demo.akhilesh-r-3612.chatgpt.site/')
qr.make()
n=qr.getModuleCount()
init((n+10)*6,(n+10)*6)
rect(0,0,(n+10)*6,(n+10)*6,23,white)
for y in range(n):
    for x in range(n):
        if qr.isDark(y,x):rect((x+5)*6,(y+5)*6,6,6,0,ink)
save('qr')
