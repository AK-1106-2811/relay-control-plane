"""Relay | Once. Time is in seconds, coordinates in 1080p design pixels."""
from pathlib import Path
import math, sys, subprocess,time
from functools import lru_cache
from math import sin,cos,pi
import numpy as np
import moderngl as gl
from PIL import Image
import imageio_ffmpeg
root=Path(__file__).parent
tmp=Path('tmp/film')
delivery=Path('output/launch')
delivery.mkdir(exist_ok=True,parents=True)
preview='draft' in sys.argv
W,H=(960,540) if preview else (2880,1620)
ctx=gl.create_standalone_context()
print(ctx.info['GL_RENDERER'],flush=True)
scene_tex=ctx.texture((W,H),4)
target=ctx.framebuffer([scene_tex])
final=ctx.simple_framebuffer((1920,1080) if not preview else (W,H),components=4)
target.use()
ctx.enable(gl.BLEND)
ctx.blend_func=gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA
vertex="""#version 330
uniform vec2 center,size;
uniform mat3 spin;
uniform float focus;
out vec2 uv;
void main(){
 uv=vec2(gl_VertexID%2,gl_VertexID/2);
 vec3 p=spin*vec3((uv-.5)*size,0.);
 float w=1.+p.z/focus;
 gl_Position=vec4(((center-vec2(960.,540.))*w+p.xy)/vec2(960.,540.),0.,w);
}"""
def program(f):
    p=ctx.program(vertex_shader=vertex,fragment_shader=f)
    return p,ctx.vertex_array(p,[])
base=program((root/'sky.frag').read_text())
obj=program((root/'studio.frag').read_text())
tile=program("""#version 330
in vec2 uv;
out vec4 frag;
uniform sampler2D src;
uniform float opacity,lod,crop;
void main(){
 if(uv.x>crop)discard;
 vec4 a=texture(src,uv,lod);
 frag=vec4(a.rgb,a.a*opacity);
}""")
exposure=program("""#version 330
in vec2 uv;
out vec4 frag;
uniform sampler2D source;
uniform float weight;
void main(){
 vec2 k=.35/vec2(textureSize(source,0));
 vec4 color=(texture(source,uv+k)+texture(source,uv-k)+texture(source,uv+vec2(k.x,-k.y))+texture(source,uv+vec2(-k.x,k.y)))*.25;
 frag=vec4(color.rgb,weight);
}""")
decal=program("""#version 330
in vec2 uv;
out vec4 frag;
uniform vec4 color;
uniform float radius;
void main(){
 float r=length(uv*2.-1.);
 float m=radius>0.?exp(-pow((r-radius)*38.,2.)):exp(-r*r*5.);
 frag=vec4(color.rgb,color.a*m);
}""")
@lru_cache(256)
def rot(x=0,y=0,z=0):
    a,b,c,d,e,f=cos(x),sin(x),cos(y),sin(y),cos(z),sin(z)
    return np.array([[c*e,d*b*e-a*f,d*a*e+b*f],[c*f,d*b*f+a*e,d*a*f-b*e],[-d,c*b,c*a]],'f4').T.tobytes()
@lru_cache(None)
def get(key):
    im=Image.open(tmp/'art'/(key+'.png')).convert('RGBA')
    tex=ctx.texture(im.size,4,im.tobytes())
    tex.build_mipmaps()
    tex.filter=(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR)
    tex.repeat_x=tex.repeat_y=False
    return tex,im.width/2,im.height/2
def draw(pair,x,y,w,h,spin=rot(),focus=1960,**kw):
    p,v=pair
    p['center'].value=x,y
    p['size'].value=w,h
    p['focus'].value=focus
    p['spin'].write(spin)
    for k,value in kw.items():
        if k in p:
            if isinstance(value,bytes):p[k].write(value)
            else:p[k].value=value
    v.render(gl.TRIANGLE_STRIP,vertices=4)
def plane(key,x=960,y=540,s=1,a=1,rx=0,ry=0,rz=0,blur=0,crop=1):
    if a<=.001 or s<=.001:return
    tex,w,h=get(key)
    tex.use()
    draw(tile,x,y,w*s,h*s,rot(rx,ry,rz),opacity=min(a,1),lod=blur,crop=crop)
def glow(x,y,w,h,a,rgb=(.10,.06,.44),rad=0):
    if a>0:draw(decal,x,y,w,h,color=(*rgb,a),radius=rad)
def solid(k,x,y,size,rx=0,ry=0,rz=0,a=1,join=.46,blink=1):
    if a<.001 or size<1:return
    aspect=1.76 if k==2 else 1.
    scale=3.12 if k!=2 else 4.4
    draw(obj,x,y,size*scale*aspect/2,size*scale/2,opacity=a,rot=rot(rx,ry,rz),scale=scale,kind=k,join=join,blink=blink,aspect=aspect)
def clamp(x):return min(1,max(0,x))
def u(a,b):return clamp((t-a)/(b-a))
def E(a,b):
    x=u(a,b)
    return x*x*x*(10+x*(-15+6*x))
def O(a,b):return 1-(1-u(a,b))**4
def pulse(x,d=.105):return math.exp(-((t-x)/d)**2)
def tween(keys):
    for (a,x),(b,y) in zip(keys,keys[1:]):
        if t<b:return x+(y-x)*E(a,b)
    return keys[-1][1]
def title(k,start,y,end=30,x=960,s=1,delay=.42):
    v=O(start,start+delay);b=E(end-.29,end)
    plane(k,x,y+(1-v)*98-b*78,s*(.9+.10*v+.015*sin(t*2.)),(1-b)*v,rx=(1-v)*.64,blur=3*(1-v)+2*b)
def bot(i,x,y,size,yaw,pitch,roll,alpha=1):
    glow(x,y+size*.45,size*1.68,size*.47,.25*alpha)
    blink=1-.99*sum(pulse(m,.046) for m in ([1.14,2.84,16.85,19.24] if not i else [.83,3.46,17.55,19.78]))
    solid(i,x,y,size,pitch,yaw,roll,alpha,blink=max(.01,blink))
def cursor(x,y,press=0,s=1,tilt=0):
    if s<=.001:return
    if press:
        r=82+123*(1-press)
        glow(x,y,r,r,press,(.48,.36,1.),.81)
    w=158*(1-.24*press)*s
    glow(x+w*.48,y+w*.65,w*1.67,w*1.32,.35)
    solid(4,x+.34*w,y+.36*w,w,-.17+press*.24,-.24,.035+tilt)
def fleet(z,alpha,drift=0):
    # Three rings at independent depths drift through the lens.
    for j in range(23,-1,-1):
        d=1.32+(j//8)*.83+.16*sin(5*j)-z
        if d<.12:continue
        ang=j*2.399+t*.06+drift
        r=1.03+.16*cos(j*9.1)
        x=960+1370*cos(ang)*r/d
        y=540+868*sin(ang)*r/d
        if abs(x-960)>1100+490/d or abs(y-540)>630+290/d:continue
        mask=clamp((abs(x-960)-485)/340) if t<5 or t>15 else 1
        plane('bg'+str(j%5),x,y,.94/d,alpha*min(1,1.85/d)*(.12+.88*mask),-.25*sin(j+t),-.52*cos(ang),.15*sin(j+t),min(3.65,2.4+abs(d-1.8)*.74))
def frame(sec):
    global t
    t=sec
    dark=tween([(0,.22),(.7,.02),(4.69,.0),(5.22,.18),(6.48,.14),(7.,1),(9.36,1),(10,.02),(12.86,.05),(13.7,1),(15.48,1),(16.18,0),(20.14,.0),(20.6,1),(21.44,0)])
    rush=sum(pulse(x,.31) for x in [1.53,3.92,4.95,6.78,9.57,13.78,15.62,20.6])
    draw(base,960,540,1920,1080,tm=t,deep=dark,speed=rush,flare=.34*(pulse(6.83)+pulse(15.72)+pulse(20.85)))
    if t<5.2:
        transition=E(1.22,1.89)
        exit=E(4.63,5.16)
        flock=.47-.34*E(1.32,2.13)
        fleet(.3+.84*transition,flock*(1-exit)*.72,.12)
        # The two agent heads recede onto their editor windows.
        for i in range(2):
            side=i*2-1
            v=O(-.17+i*.14,.77+i*.15)
            y=460-131*transition+sin(t*4+i)*17
            x=960+side*(337+84*transition+328*(1-v))
            if t>1.18:
                f=E(1.31+.09*i,1.98+.09*i)
                zoom=E(3.33,4.12)
                cy=580+540*(1-f)+zoom*16+16*sin(t*2+i)+exit*470
                cx=960+side*(429+342*(1-f)+exit*879+zoom*17)
                s=(.71+.29*f+.081*zoom)*(1+exit*.88)
                ry=side*(.43-.316*zoom+.33*(1-f))+.11*sin(2*t)
                rx=-.18+.15*zoom
                rz=.039*side+.028*sin(t*2)
                plane('code'+str(i),cx,cy,s,f,rx,ry,rz)
                if t>=2.53:
                    amount=O(2.54+.052*i,3.55)
                    plane('edit'+str(i),cx,cy+45*s,s,f,rx,ry,rz,crop=amount)
                plane('name'+str(i),cx,cy-257*s,.92*s,f,ry=ry*.6,rz=rz)
                discount=O(3.64+.33*i,4.03+.33*i)
                plane('off',cx+side*29,cy+254-49*discount,discount*(1+.08*pulse(4.01+.33*i)),discount,rz=.027*side)
            bot(i,x+side*246*transition,y+8*(1-v), (466+262*(1-v))*(1-.76*transition),side*(.26+.78*(1-v))+.09*sin(t*4),.15*sin(t*3.3),side*(.15+.6*(1-v))+.08*sin(t*4),1-E(1.33,1.72))
        title('intro',-.06,824,1.54)
        title('two',1.51,142,3.21)
        title('same',3.18,143,4.88)
    if 4.76<=t<7.12:
        v=O(4.78,5.45);e=E(6.43,7.05)
        title('git',4.84,352,6.89,589)
        title('clean',5.11,469,6.95,589)
        plane('noconflict',590,654+80*(1-O(5.56,6.12)),1,O(5.56,6.06)*(1-e))
        # The two separate files pass a clean merge check.
        for i in [1,0]:
            sign=i*2-1
            x=1404+sign*(64+71*sin((t-5)*2.2))+724*(1-v)+e*730
            y=524+sign*(137+22*sin(t*2.7))
            plane('file'+str(i),x,y,1.17+.14*v,v,-.19,.39-.23*v,-.11+.18*i+.085*sin(t*2))
        cursor(1684-330*E(5.14,6.09),850-250*E(5.14,6.09),pulse(6.01),v*(1-e),sin(t*4)*.12)
    if 6.42<=t<14.18:
        open=E(6.48,7.61);push=E(7.65,8.92);zoom=E(9.13,9.92)
        exit=E(13.86,14.32)
        fleet(-1.4+open*1.94+push*.91,.96*E(6.48,6.9)*(1-.58*zoom)*(1-exit),.24*t)
        sx=1.02+.26*push+.25*zoom
        x=960-213*push-200*zoom
        y=646+600*(1-open)-91*push
        plane('dash',x,y,sx*(.5+.5*open),E(6.57,7.04)*(1-.67*zoom)*(1-exit),-.25+.24*push,-.54+.66*push,-.094+.104*push,zoom*3.7)
        title('found',6.81,128,8.54,s=1.04)
        if t<9.97:
            f=E(8.04,9.02)
            cursor(1770-524*f,1030-126*f,pulse(9.04),E(7.89,8.48)*(1-zoom),-.28*(1-f))
        if t>=9.19:
            pop=O(9.23,10.19)
            j=E(11.28,12.62)
            link=E(12.62,13.47)
            cx=960+440*(1-pop)-exit*1350
            cy=539+98*(1-pop)-153*j-179*link
            sz=.86+.27*pop+.20*j+.085*link
            ry=.43*(1-pop)-.16+.32*j
            plane('compare'+str(int(t>=11.02)+int(t>=13.49)),cx,cy,sz,pop*(1-exit),.019+.052*j,ry,-.015+.025*j)
            if t<14.32:
                px=tween([(9.32,1544),(10.98,1260),(11.49,1330),(12.42,1340),(13.48,425),(13.82,1180)])
                py=tween([(9.32,982),(10.99,474),(11.45,475),(12.4,513),(13.49,475),(13.82,639)])
                cursor(px,py,pulse(11.02)+pulse(13.49)+pulse(13.84,.07),pop*(1-exit),.05+.19*sin(t*3))
    if 13.62<=t<16.14:
        enter=E(13.83,14.35)
        join=E(14.24,14.58)
        out=E(15.32,16.10)
        size=525*enter*(1-out*.67)
        x=960+880*(1-enter)
        y=505+29*sin(5*t)-out*380
        glow(x,y+214,1100,196,.22*enter*(1-out))
        solid(2,x,y,size,.42+.27*sin((t-14)*3.8),.49*cos((t-14)*2.7),.35-(1-enter)*1.4-.21*join,1-out,1.53-1.05*join)
        glow(960,502,832,627,.54*pulse(14.54,.092),(1,1,1))
        title('linked',14.47,835,15.63)
    if 15.41<=t<20.98:
        v=E(15.41,16.19)
        end=E(20.06,20.92)
        shift=E(17.82,18.58)
        fleet(1.54-v*.93+end*1.14+shift*.51,v*.31*(1-end),.29+shift*.42)
        for i in range(2):
            sign=i*2-1
            enter=O(15.53+i*.38,16.46+i*.38)
            x=960+sign*(409+720*(1-enter)+end*1240)+shift*(-1250 if i==0 else -19)
            y=493+23*sin(3.8*t+i)+40*(1-enter)-shift*50
            hold=E(17.10,17.53) if i else 0
            bot(i,x,y,(380+86*(1-enter)-31*hold+shift*237)*(1+end),sign*(.29+.11*cos(t*4)+shift*.14),.15*sin(t*4+i),sign*.12*cos(t*3+i)-shift*.15,enter)
            a=O(16.18+.92*i,16.62+.92*i)
            plane('status'+str(i),x,806+82*(1-a)+41*shift,1.04+.08*pulse(16.58+i*.95)+.15*shift,a,ry=.18*sign)
        title('wait',15.68,166,18.22)
        title('zero',18.22,425,20.49,557,1,.59)
        title('dup',18.50,658,20.48,557)
        if t>16:
            solid(2,960,512,185*E(16.24,17.04)*(1-shift),.49+.25*sin(t*3),.29*cos(t*3),.17)
    if t>=20.16:
        v=O(20.19,21.28)
        lock=E(20.91,21.86)
        x=960-211*lock
        y=525-195*lock
        size=498*(1-.647*lock)
        glow(x,y+size*.48,size*1.68,size*.39,.18*v)
        solid(3,x,y,size*(1+.56*(1-v)),.74*(1-v)-.03,4.9*(1-v)+.08*sin(3*t)*(1-lock),-.75*(1-v),v)
        plane('relay',1078+128*(1-lock),328,1,E(21.42,21.87))
        title('more',21.73,522,30,960,1,.48)
        title('once',23.12,617,30,960,1,.42)
        plane('qr',960,807,.90,E(21.26,21.86))
        plane('try',960,970,1.1,E(21.41,21.92))
    # Motion blur for rapid rack and push moves. Integrate a 160 degree shutter.
def photograph(sec, shoot=frame, moves=None):
    fast=any(a<=sec<=b for a,b in (moves or [(0,.69),(1.22,2.07),(4.63,5.34),(6.4,7.66),(8.2,10.0),(12.62,14.62),(15.32,16.69),(17.82,18.6),(20.06,21.86)]))
    samples=4 if fast and not preview else 1
    for j in range(samples):
        target.use()
        shoot(max(0,sec+((j+.5)/samples-.5)*.45/60))
        final.use()
        scene_tex.use()
        draw(exposure,960,540,1920,1080,weight=1/(j+1))
    return final.read(components=4,alignment=1)
def main(shoot=frame, moves=None, work=tmp, name='Relay-Once', proof_times=None, duration=25):
    if 'stills' in sys.argv:
        moments=[.14,.88,1.64,2.36,3.16,4.16,5.26,6.12,6.94,7.69,8.95,9.89,11.27,12.51,13.56,14.18,14.85,15.78,16.77,17.67,19.47,20.60,21.78,24.15]
        board=Image.new('RGB',(4*448,6*252))
        for j,sec in enumerate(proof_times or moments):
            im=Image.frombytes('RGBA',final.size,photograph(sec,shoot,moves))
            board.paste(im.resize((448,252),Image.Resampling.LANCZOS),(j%4*448,j//4*252))
        board.save(work/'proof.jpg',quality=94)
        return
    fps=30 if preview else 60
    out=work/'draft.mp4' if preview else delivery/(name+'.mp4')
    cmd=[imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-y','-f','rawvideo','-pixel_format','rgba','-video_size',f'{final.width}x{final.height}','-framerate',str(fps),'-i','-','-i',str(work/'mix.wav'),'-vf','scale='+('960:540' if preview else '1920:1080')+':flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p','-c:v','libx264','-preset','veryfast' if preview else 'fast','-crf','18' if preview else '15','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','256k','-movflags','+faststart',str(out)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    start=time.time()
    for i in range(duration*fps):
        p.stdin.write(photograph(i/fps,shoot,moves))
        if i%fps==0:print(i,round(time.time()-start,1),flush=True)
    p.stdin.close()
    assert p.wait()==0
if __name__=='__main__':main()
