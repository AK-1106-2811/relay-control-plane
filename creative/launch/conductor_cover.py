"""In Sync poster using the launch film's moving sculptures and set."""
from conductor import r,en,draw,plane,bot,back,fly,kinds
from PIL import Image

def poster(t):
    r.t=t
    draw(back,960,540,1920,1080,tm=2.,day=0.,heat=0.,drive=.27,speed=.3,ending=.15)
    fly(180,-.38,.38,-317,-56)
    r.glow(508,534,2290,1711,.96,(.017,.033,.068))
    plane('tslabel',231,81)
    en.logo(1747,172,197)
    for i,(x,y,w,roll) in enumerate([(1144,314,293,-.25),(1448,449,342,.17),(1113,710,361,-.13),(1587,772,241,.24)]):
        bot(kinds[i],x,y,w,-.37 if i%2==0 else .32,.13,roll)
    plane('ctcover0',467,412)
    plane('ctcover1',466,568)
    plane('ctcover2',461,745)

if __name__=='__main__':
    from art import typeplane
    typeplane('ctcover0','Four agents.',124,650,'#ffffff')
    typeplane('ctcover1','One repo.',151,650,'#7fffb9')
    typeplane('ctcover2','Who’s coordinating them?',54,550,'#ffffff',-.042)
    frame=r.photograph(.73,poster,[(3,4)])
    Image.frombytes('RGBA',r.final.size,frame).convert('RGB').save(
        r.delivery/'RELAY-In-Sync-Cover.jpg',quality=96,subsampling=0)
