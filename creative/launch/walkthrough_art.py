"""Large type and focused interaction layers for the 45-second social cut."""
from art import init,rect,txt,save,typeplane,white,ink,tick,path
green='#65ffc0'
deep='#006746'
for name,caption,size,color in [
    ('map','See each agent’s plan in Relay.',80,ink),
    ('scope','Reserve a single function.',93,ink),
    ('split','Work in parallel in one file.',87,deep),
    ('busy','Need the same code?',91,ink),
    ('options','Wait for your turn.',91,ink),
    ('route','Or pick up',89,white),('another','another issue.',90,green),
    ('clean','A clean merge.',92,white),('risk','A hidden mistake.',89,'#ff9777'),
    ('flag','Same discount. Two files.',83,white),
    ('test','Test both changes together.',77,white),
]:
    typeplane('w'+name,caption,size,650,color)
for i,(fn,col,bg) in enumerate([('tax()','#094bb5','#eef5ff'),('shipping()','#91500e','#fff6df')]):
    init(524,66)
    rect(0,0,524,66,16,bg,col,2)
    txt(262,33,fn,37,550,col,'mm',True)
    save('wfn'+str(i),True)
for i,(label,dark) in enumerate([('10% off','#1359be'),('10% off','#a15405')]):
    init(454,63)
    rect(0,0,454,63,16,dark)
    txt(227,31,label,36,650,white,'mm',k=-1.2)
    save('wdiscount'+str(i),True)
for i,(caption,width) in enumerate([('Queue Gold',290),('Run combined test',432),('Keep cart discount',432)]):
    init(width,90)
    rect(0,0,width,90,20,'#5742df','#958cf9',2)
    txt(width/2,44,caption,37,650,white,'mm',k=-1.15)
    save('wbutton'+str(i),True)
init(564,89)
rect(0,0,564,89,27,'#0f1926','#43665c',2)
tick(39,33,green,1.45)
txt(105,45,'Both branches pass alone',34,650,white,k=-1)
save('wpass',True)
