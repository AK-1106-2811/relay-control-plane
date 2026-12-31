"""Perspective dolly through a four-way loom. All dimensions in world units."""
from math import sin, cos
import numpy as np
import render as r
import moderngl as gl

def rail(index,z):
    phase=index*np.pi*.5+.50
    a=phase+.70*np.sin(.0052*z+.35)+.0029*z
    radius=518.+95.*np.cos(.011*z+phase)+82.*np.sin(.007*z+phase*2)
    return np.stack((radius*np.cos(a),.76*radius*np.sin(a),z),-1)

def unit(a):
    return a/np.linalg.norm(a,axis=-1,keepdims=True)

def build():
    verts,faces=[],[]
    base=0
    for i in range(4):
        z=np.linspace(-1300,6000,670)
        main=rail(i,z)
        tangent=unit(np.gradient(main,axis=0))
        nx=unit(np.cross(tangent,[0.,1.,0.]))
        ny=np.cross(tangent,nx)
        for k in range(-2,3):
            # Satellite filaments wrap the polished trunk along a local orthogonal frame.
            if k:
                phi=.011*z+k*1.03
                radius=44+11*abs(k)
                ctr=main+radius*(nx*np.cos(phi[:,None])+ny*np.sin(phi[:,None]))
            else:ctr=main
            count=8 if k else 28
            phi=np.pi*2*np.arange(count)/count
            n=nx[:,None]*np.cos(phi)[None,:,None]+ny[:,None]*np.sin(phi)[None,:,None]
            p=ctr[:,None]+n*(4.4 if k else 34.)
            flat=np.column_stack([p.reshape(-1,3),n.reshape(-1,3)])
            verts.append(np.column_stack([flat,np.full(len(flat),i),np.full(len(flat),k)]))
            v=np.arange((len(z)-1)*count)
            b=v+1-count*(v%count==count-1)
            faces.append(base+np.stack([v,b,v+count,b,b+count,v+count],1))
            base+=len(flat)
    return r.ctx.buffer(np.vstack(verts).astype('f4').tobytes()),r.ctx.buffer(np.vstack(faces).astype('i4').tobytes())

program=r.ctx.program(vertex_shader="""#version 330
in vec3 pos,norm;
in vec2 lane;
out vec3 N,P;
out vec2 line;
uniform float bank,depth;
uniform vec2 pan;
void main(){
 float a=cos(bank),b=sin(bank);
 mat2 R=mat2(a,b,-b,a);
 N=vec3(R*norm.xy,norm.z);
 vec3 c=vec3(R*(pos.xy-pan),pos.z-depth);
 float nearZ=75.,farZ=4800.;
 gl_Position=vec4(c.xy*vec2(1.15,2.044444),(c.z*(farZ+nearZ)-2.*nearZ*farZ)/(farZ-nearZ),c.z);
 P=c;
 line=lane;
}""",fragment_shader="""#version 330
in vec3 N,P;
in vec2 line;
out vec4 frag;
uniform float depth,alpha,phase;
void main(){
 float i=line.x;
 vec3 tint=i<.5?vec3(.17,.99,.62):i<1.5?vec3(1.,.55,.12):i<2.5?vec3(.62,.35,1.):vec3(.12,.56,1.);
 vec3 n=normalize(N),v=normalize(P),rr=reflect(v,n);
 float fres=pow(1.-abs(dot(v,n)),3.);
 float f=rr.y+.14*rr.x+.06*sin(P.z*.01);
 float bar=exp(-pow(abs(f-.44)*14.,2.))+.60*exp(-pow(abs(f+.46)*7.,2.));
 float shine=.2+.8*pow(abs(rr.x),6.);
 float u=fract((P.z+depth)*.00074+phase+.16*i+.02*line.y);
 float pulse=exp(-pow((u-.5)*18.,2.));
 float ring=smoothstep(.86,.89,cos((P.z+depth)*.058));
 vec3 c=tint*(.34+.26*shine+.49*fres+.68*pulse);
 c+=.76*bar+.63*fres+.19*shine+.6*pulse;
 if(abs(line.y)<.5)c=mix(c,vec3(.09,.115,.16)+.67*bar+shine*.39,ring*.22);
 else c=mix(c,tint+.54*bar+.72*pulse,.53);
 frag=vec4(c,alpha*(1.-smoothstep(690.,2460.,P.z))*smoothstep(80.,370.,P.z));
}""")
vb,ib=build()
mesh=r.ctx.vertex_array(program,[(vb,'3f 3f 2f','pos','norm','lane')],ib)
depthbuffer=r.ctx.depth_renderbuffer((r.W,r.H))
stage=r.ctx.framebuffer([r.scene_tex],depthbuffer)

def fly(z,roll,a,x=0,y=0):
    if a<=.0001:return
    stage.use()
    # Clear depth alone. The graded sky already occupies the color attachment.
    stage.color_mask=(False,False,False,False)
    stage.clear(depth=1)
    stage.color_mask=(True,True,True,True)
    stage.use()
    r.ctx.enable(gl.DEPTH_TEST)
    for key,value in dict(depth=z,bank=roll,alpha=a,phase=r.t*.94,pan=(x,y)).items():
        program[key].value=value
    mesh.render()
    r.ctx.disable(gl.DEPTH_TEST)
    r.target.use()
