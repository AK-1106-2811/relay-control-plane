"""Optical layers unique to the flagship. Shared scenes use their original artwork."""
import sys
from conductor_art import (init,rect,txt,save,typeplane,tick,white,dark,slate,mint,deep,
                           lemon,colors,panel,label,glyph,code,center,rule)
amber = '#a34710'
receipts = 'receipts' in sys.argv
prefix = 'rc' if receipts else 'fs'
for key,words,size,col in [
    ('hook','Who keeps them in sync?',91,mint), ('repo','One repo.',106,white),
    ('pass','Both pass alone.',96,white), ('combined','Test them together.',95,white),
    ('twice','Two discounts.',96,lemon), ('over','One too many.',96,white),
    ('each','Each branch takes 10% off.',56,mint), ('review','Compare the changes.',91,dark),
    ('choose','Keep one. Pause the other.',85,dark), ('weak','A test to review.',86,dark),
    ('update','Review the update.',93,dark), ('checked','Rechecked on GitHub.',91,dark),
    ('block','Blocked until revised',53,lemon),
    ('total','Combined total',49,lemon), ('expected','Expected total',49,mint),
    ('bad','$81',226,white), ('good','$90',226,white),
    ('calc','$100   ×   0.90   ×   0.90',58,white),
    ('local','Local comparison with tests',46,white),
    ('title','Four agents.',124,white),('title2','One repo.',143,mint),
    ('title3','Who keeps them in sync?',55,white)
]:
    typeplane('fs'+key,words,size,650,col,-.05)

for i,(name,c,func) in enumerate([('Codex',colors[1],'tax()'),('Cursor',colors[2],'shipping()')]):
    panel(637,244)
    rect(30,30,10,184,5,c)
    label(67,70,name+'   /   Reserved',c,34)
    code(65,158,func,dark,51)
    save('fsFn'+str(i),True)
    for j,tag in enumerate((['Reserved','Released'] if not i else ['Waiting','Reserved'])):
        panel(483,88)
        glyph(26,44,c)
        center(257,44,name+'   /   '+tag,deep if i==j else slate,37)
        save(f'fsOwner{i}{j}',True)

panel(1440,653)
code(65,74,'checkout.js',dark,51)
label(1027,75,'File reservations',slate,39)
rule(0,146,1440)
rect(62,487,1316,117,29,'#dbf9ed')
tick(331,528,deep,2.08)
center(773,546,'Separate branches',deep,53)
save('fsCode',True)

for j in range(2):
    panel(1344,580)
    code(66,73,'checkout.js',dark,49)
    label(916,72,'Whole file',slate,40)
    rule(0,140,1344)
    for i,(name,c,state) in enumerate([
        ('Codex',colors[1],'Working'),('Cursor',colors[2],'Waiting' if j else 'Blocked')]):
        x=49+639*i
        rect(x,185,604,171,26,'#fff2dc' if i else '#eff5ff')
        glyph(x+38,271,c)
        label(x+84,270,name,dark,50)
        label(x+333,270,state,c,46)
    rect(52,401,462,124,25,deep if j else dark)
    center(283,463,'Queued' if j else 'Queue Cursor',white,49)
    label(563,464,'Next in line' if j else 'Both need the same file',slate,42)
    save('fsQueue'+str(j),True)

for i,(name,c,file) in enumerate([('Codex',colors[1],'checkout.cjs'),('Claude Code',colors[0],'payment.cjs')]):
    panel(638,289)
    glyph(41,63,c)
    label(86,63,name,c,41)
    code(41,145,file,dark,50)
    tick(46,220,deep,1.64)
    label(110,233,'Test passed',deep,40)
    save('fsBranch'+str(i),True)
    panel(696,204)
    label(44,54,['Checkout','Payment'][i],slate,39)
    code(41,135,['$100  to  $90','$90   to  $81'][i],dark,63)
    save('fsMath'+str(i),True)

# Compare two independently written changes before the person picks a lead.
for j in range(3):
    panel(1424,628)
    label(59,73,'Email receipt' if receipts else '10% discount',dark,52)
    label(938,73,'Competing changes',slate,42)
    rule(0,146,1424)
    changes = [
        ('Codex',colors[1],'checkout.ts','sendReceipt(order)'),
        ('Claude Code',colors[0],'payments.ts','sendReceipt(order)')] if receipts else [
        ('Codex',colors[1],'checkout.cjs','n - n / 10'),
        ('Claude Code',colors[0],'payment.cjs','n * 0.9')]
    for i,(name,c,fn,change) in enumerate(changes):
        x=46+684*i
        active=j>i
        rect(x,188,647,389,29,('#fff3e1' if i else '#e3faf1') if active else '#f2f5fb')
        glyph(x+42,248,c)
        label(x+85,248,name,c,43)
        code(x+42,322,fn,slate,39)
        code(x+42,396,change,dark,48)
        rect(x+36,462,575,87,19,(amber if i else deep) if active else dark)
        center(x+323,506,(['Lead change','Paused'][i] if active else ['Keep this fix','Pause this PR'][i]),white,40)
    save(prefix+'Compare'+str(j),True)

for i in range(3):
    panel(1352,553)
    label(54,73,'Pull request',dark,49)
    code(875,73,'receipt.test.ts' if receipts else 'retry.test.ts',slate,37)
    rule(0,145,1352)
    rect(48,184,1256,129,26,'#e0faee')
    tick(92,230,deep,2.08)
    code(199,248,'expect(sent).toBe(1)' if receipts else 'expect(retries).toBe(3)',dark,55)
    label(52,399,['Updated by Codex','Reviewer approved','Reviewer approved'][i],deep if i else slate,37)
    label(52,472,['Review required','Rechecking…','RELAY check passed'][i],dark,44)
    if not i:
        rect(717,368,581,130,25,dark)
        center(1008,433,'Confirm and recheck',white,44)
    save(prefix+'Git'+str(i),True)

if receipts:
    import receipts_art
