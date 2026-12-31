"""Optical layers and the simulated plan, task and review details."""
from art import init,rect,txt,save,typeplane,tick,path,white
dark='#081629'
slate='#515f72'
steel='#e2e8f3'
mint='#78ffc0'
deep='#047454'
lemon='#ffcb85'
colors=['#8851ed','#1965e6','#be6309','#078261']
names=['Claude Code','Codex','Cursor','Gemini']
for key,words,size,color in [
    ('four','Four AI coding agents.',112,white),
    ('one','One shared repo.',105,white),
    ('me','Me',72,dark),('group','How did I become',88,dark),
    ('chat','their group chat?',101,deep),
    ('brand','RELAY',157,white),
    ('coord','Coordination for AI coding agents',64,mint),
    ('plans','Share plans before editing.',83,dark),
    ('remove','Drop a field.',110,white),
    ('uses','Still in use.',101,lemon),
    ('clash','Different files.',87,white),
    ('clash2','One conflict.',88,lemon),
    ('parallel','Work in parallel.',96,dark),
    ('same','Two functions. One file.',85,dark),
    ('busy','Need the same code?',92,dark),
    ('pass','Automatic handoff.',98,white),
    ('task','Pick up the next',85,dark),('task2','available issue.',89,deep),
    ('before','Review before merging.',88,dark),('weak','A weaker test.',96,dark),
    ('back','Send it back',88,white),('who','to the agent.',95,mint),
    ('run','Run more agents.',103,white),('stay','Stay in control.',103,mint),
    ('ready','Ready for review',47,deep),
]:
    typeplane('ct'+key,words,size,650,color,.025 if key=='brand' else -.055)

def panel(w,h,fill=white):
    init(w,h)
    rect(0,0,w,h,32,fill,'#cdd9e9' if fill==white else '#4a5671',2)
def label(x,y,s,col=slate,sz=32):
    txt(x,y,s,sz,650,col,k=-sz*.035)
def glyph(x,y,c):
    rect(x,y-9,18,18,9,c)
def code(x,y,s,col=dark,sz=40):
    txt(x,y,s,sz,550,col,'lm',True,-.033*sz)
def center(x,y,s,col=dark,sz=42):
    txt(x,y,s,sz,650,col,'mm',k=-.04*sz)
def rule(x,y,w):
    path([(x,y),(x+w,y)],steel,2)
for i,name in enumerate(names):
    panel(318,81)
    glyph(26,41,colors[i])
    center(174,40,name,dark,36)
    save('ctname'+str(i),True)
    panel(493,130)
    glyph(26,39,colors[i])
    label(62,39,name,colors[i],29)
    label(30,87,['Who owns auth?','Is this file free?','Can I start now?','Still using email?'][i],dark,39)
    save('ctmsg'+str(i),True)
    panel(386,92,dark)
    glyph(26,46,['#bc93ff','#6cacff','#ffc37b',mint][i])
    label(62,46,['Refresh checkout','Rotate tokens','Load images','Email receipts'][i],white,35)
    save('ctplan'+str(i),True)

for i,(file,action,c,shade) in enumerate([
        ('schema.sql','Remove','#bb331d','#fff1e8'),('receipts.ts','Use',deep,'#d8f9eb')]):
    panel(721,357)
    glyph(45,55,colors[1 if not i else 3])
    label(84,55,['Codex','Gemini'][i],dark,37)
    code(380,55,file,slate,36)
    rule(0,109,721)
    rect(38,149,212,65,18,shade)
    center(144,181,action,c,36)
    code(44,271,'users.email',dark,65)
    save('ctclaim'+str(i),True)
panel(891,105,'#34201c')
glyph(37,52,lemon)
center(473,52,'Both plans depend on users.email',lemon,45)
save('ctalert',True)
panel(738,272)
label(48,61,'Shared field',slate,35)
code(48,138,'users.email',dark,54)
label(48,214,'Check with Gemini before removal',colors[2],37)
save('ctwarn',True)

for i,(agent,text,c) in enumerate([('Blue','tax()',colors[1]),('Gold','shipping()',colors[2])]):
    panel(619,249)
    rect(26,28,11,193,5,c)
    label(67,75,agent+'   /   Reserved',c,35)
    code(65,157,text,dark,53)
    save('ctfn'+str(i),True)
panel(476,97,dark)
code(96,48,'checkout.js',white,43)
glyph(44,48,mint)
save('ctfile',True)
for i in range(2):
    panel(896,521)
    label(49,72,'Approved issues',dark,51)
    code(586,73,'relay_next',slate,33)
    for j,(s,tag) in enumerate([('#41   Email receipts','Busy'),('#42   Sales report','Reserved' if i else 'Open')]):
        y=140+j*141
        rect(38,y,820,121,23,'#dcfaec' if i*j else '#f4f7fc',deep if i*j else steel,2)
        label(68,y+60,s,dark,43)
        txt(827,y+60,tag,36,650,deep if j else '#9a4b17','rm')
    glyph(56,457,deep if i else slate)
    label(97,457,'Plan shared with the team' if i else 'Choose an independent issue',deep if i else slate,34)
    save('ctpick'+str(i),True)

for i in range(3):
    panel(1177,550)
    label(51,64,'Branch comparison',dark,49)
    code(745,64,'retry.test.ts',slate,38)
    rule(0,128,1177)
    for j,(s,title) in enumerate([('expect(retries).toBe(3)','Before'),('expect(retries > 0).toBe(true)','After')]):
        yy=161+126*j
        rect(35,yy,1107,105,18,'#fff1da' if i and j else '#f4f7fc')
        label(68,yy+53,title,colors[2] if i and j else slate,34)
        code(235,yy+52,s,dark,42)
    glyph(53,469,colors[2] if i else colors[1])
    label(92,469,'Exact value no longer checked' if i else 'Inspecting test changes',colors[2] if i else slate,35)
    rect(760,422,381,93,22,dark if i==1 else '#485566')
    center(950,469,'Request changes',white,37)
    save('ctdiff'+str(i),True)

for i in range(2):
    panel(823,425)
    glyph(38,62,colors[1])
    label(74,62,'Codex',colors[1],37)
    code(476,62,'retry.test.ts',slate,32)
    label(40,147,'Changes requested' if i else 'Request changes',dark,48)
    rect(40,200,742,83,18,'#f5f7fa',steel,2)
    rect(40,309,742,80,19,deep if i else dark)
    center(414,350,'Sent to Codex' if i else 'Send change request',white,35)
    save('ctsend'+str(i),True)
typeplane('ctnote','Check for exactly three retries.',38,550,dark,-.031)
init(690,85)
rect(0,0,690,85,0,white)
rect(14,11,492,59,16,'#dbf9ed')
tick(36,27,deep,1.3)
label(93,40,'Separate branches',deep,32)
save('ctparallelNote')
