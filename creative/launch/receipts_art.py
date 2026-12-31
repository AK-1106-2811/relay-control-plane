"""Developer handoff, receipt inbox and review artwork for One Order."""
from conductor_art import (init,rect,txt,save,typeplane,tick,white,dark,slate,mint,deep,
                           lemon,colors,panel,label,glyph,code,center,rule,path)

for key,words,size,col in [
    ('me','Me.',118,white), ('tabs','Four tabs. One messenger.',83,white),
    ('copy','Copy.',79,white), ('paste','Paste.',79,mint),
    ('sending','Who sends the receipt?',89,white),
    ('order','One order.',101,white), ('two','Two emails.',101,lemon),
    ('weak','Two receipts still pass.',84,dark),
    ('note','Test for exactly one receipt per order.',35,dark),
    ('cover','One order.',129,white),('cover2','Two emails.',127,mint),
    ('cover3','Who’s coordinating the agents?',47,white)
]:
    typeplane('rc'+key,words,size,650,col,-.04)

for i,(name,c) in enumerate([('Codex',colors[1]),('Gemini',colors[3])]):
    panel(723,405)
    glyph(41,71,c)
    label(86,70,name,c,50)
    rule(0,139,723)
    label(43,213,['Cleaning up the database','Building email receipts'][i],dark,42)
    rect(36,273,651,91,21,'#e8efff' if not i else '#e0f8eb')
    if i==0:
        code(62,320,'Remove users.email?',colors[1],43)
    else:
        label(66,320,'Paste an update…',deep,39)
    save('rcChat'+str(i),True)
panel(651,91,'#13284b')
code(26,45,'Remove users.email?',white,43)
save('rcMessage',True)

for i,(file,name,c) in enumerate([('checkout.ts','Codex',colors[1]),('payments.ts','Claude Code',colors[0])]):
    panel(688,284)
    glyph(41,56,c)
    label(86,56,name,c,42)
    code(42,136,file,slate,40)
    code(42,216,'sendReceipt(order)',dark,50)
    save('rcSendBy'+str(i),True)

for i in range(2):
    panel(1210,200)
    shade=['#e7efff','#f0e8ff'][i]
    col=[colors[1],colors[0]][i]
    rect(35,31,138,138,36,shade)
    rect(62,69,84,61,8,col)
    path([(64,74),(104,103),(144,74)],white,6)
    label(210,68,'Your receipt for order #1042',dark,51)
    label(211,139,'Thanks for your order!',slate,37)
    label(994,137,'Just now',col,32)
    save('rcMail'+str(i),True)

for j in range(2):
    panel(1177,550)
    label(51,64,'Branch comparison',dark,49)
    code(739,64,'receipt.test.ts',slate,38)
    rule(0,128,1177)
    for i,(test,cap) in enumerate([('expect(sent).toBe(1)','Before'),('expect(sent > 0).toBe(true)','After')]):
        y=161+126*i
        rect(35,y,1107,105,18,'#fff1da' if i*j else '#f4f7fc')
        label(68,y+53,cap,colors[2] if i*j else slate,36)
        code(236,y+53,test,dark,45)
    glyph(53,469,colors[2] if j else colors[1])
    label(92,469,'Any positive count passes' if j else 'Checking receipt count',colors[2] if j else slate,38)
    rect(760,422,381,93,22,dark if j else '#485566')
    center(950,469,'Request changes',white,37)
    save('rcdiff'+str(j),True)
    panel(823,425)
    glyph(38,62,colors[1])
    label(74,62,'Codex',colors[1],37)
    code(451,62,'receipt.test.ts',slate,32)
    label(40,147,'Changes requested' if j else 'Request changes',dark,48)
    rect(40,200,742,83,18,'#f5f7fa','#e2e8f3',2)
    rect(40,309,742,80,19,deep if j else dark)
    center(414,350,'Sent to Codex' if j else 'Send change request',white,35)
    save('rcsend'+str(j),True)
