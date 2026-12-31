"""Print layers for the checkout story. Build after teaser_art and walkthrough_art."""
from art import init,rect,txt,save,typeplane,tick,path,white
ink='#081530'
mint='#75ffbb'
for key,label,sz,col in [
    ('two','Two AI coding agents.',112,ink), ('one','One checkout.',116,ink),
    ('git','Git merged both changes.',99,ink),
    ('price0','$100',242,white),('price1','$90',250,mint),('price2','$81',250,'#ffae86'),
    ('start','Cart total',64,white),('once','10% off',70,white),('twice','10% off. Twice?',76,white),
    ('why','Expected $90',56,white),('name','RELAY',144,white),
    ('line','Coordination for AI coding agents',65,mint),
    ('plans','One shared repository.',85,ink),('intents','Share plans. Reserve work.',82,ink),
    ('split','Reserve by function.',89,ink),('both','Same file. Separate branches.',78,ink),
    ('busy','Need the same code?',91,ink),
    ('parallel','Take another',85,white),('next','open issue.',94,mint),
    ('twin','Same discount.',86,white),('files','Different files.',85,'#ffc098'),
    ('flag','Matching edits flagged.',82,white),('test','Test both changes together.',75,white),
    ('you','You decide',98,ink),('ship','what ships.',100,'#007052'),
    ('run','Run more agents.',106,white),('stay','Stay in control.',106,mint)
]:
    typeplane('pr'+key,label,sz,650,col,-.054 if key!='name' else .028)
init(548,110)
rect(0,0,548,110,55,'#10243a','#45777a',2)
tick(44,39,mint,2.05)
txt(114,55,'No Git conflicts',52,650,white,k=-2)
save('prclear',True)
for i,(word,col,tag) in enumerate([('tax()','#2066df','Blue'),('shipping()','#ab5b00','Gold')]):
    init(622,262)
    rect(0,0,622,262,29,'#ffffff',col,3)
    rect(33,45,13,172,6,col)
    txt(79,84,tag+'    /    Reserved',34,650,col,k=-1.15)
    txt(76,164,word,51,550,ink,mono=True)
    save('prfn'+str(i),True)
for i,word in enumerate(['cart.js','payment.js']):
    init(425,93)
    rect(0,0,425,93,30,'#111a30','#968aac',2)
    txt(212,46,word,44,550,white,'mm',True)
    save('prfile'+str(i),True)
init(592,77)
rect(0,0,592,77,8,white)
save('prmatte')
