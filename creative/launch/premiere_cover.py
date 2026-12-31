"""Social poster, rendered in the same studio and at the same resolution as the film."""
from PIL import Image
from premiere import r, en, sky, draw, plane, bot, solid, glow

def poster(t):
    r.t=t
    draw(sky,960,540,1920,1080,tm=7.2,light=0.,warm=.12,drive=2.6,energy=.07,finish=.17)
    plane('tslabel',231,81)
    en.logo(1743,174,192)
    bot(0,1156,371,456,-.42,.14,-.22)
    bot(1,1589,540,382,.40,.04,.15)
    glow(1331,800,922,376,.26,en.green)
    solid(7,1262,729,395,.07,.41,-.2)
    solid(7,1497,826,240,-.27,-.47,.25)
    plane('prposter1',475,412)
    plane('prposter2',479,564)
    plane('prposter3',479,734)

if __name__=='__main__':
    from art import typeplane
    typeplane('prposter1','Two agents.',133,650,'#ffffff')
    typeplane('prposter2','One repo.',154,650,'#78ffc8')
    typeplane('prposter3','How do they coordinate?',54,550,'#ffffff',-.04)
    rgba=r.photograph(.96,poster,[(2,3)])
    Image.frombytes('RGBA',r.final.size,rgba).convert('RGB').save(r.delivery/'RELAY-Premiere-Cover.jpg',quality=96,subsampling=0)
