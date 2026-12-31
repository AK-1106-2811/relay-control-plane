#version 330
// Analytic solids. Ray directions, normals and reflections share local space.
in vec2 uv;
out vec4 frag;
uniform float tm,scale,blink,opacity,join,aspect;
uniform mat3 rot;
uniform int kind;
float sq(float x){return x*x;}
float box(vec3 p,vec3 b,float r){
 vec3 q=abs(p)-b+r;
 return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;
}
vec2 add(vec2 a,float d,float mat){return d<a.x?vec2(d,mat):a;}
vec2 scene(vec3 p){
 vec3 q=p;
 if(kind==7 || kind==8) {
   // Machined token, with twin edge bands and raised enamel on both faces.
   float rad=length(p.xy),z=abs(p.z);
   vec2 b=vec2(rad-.87,z-.103);
   float d=length(max(b,0.))+min(0.,max(b.x,b.y))-.042;
   vec2 token=vec2(d,z<.104?3.:1.);
   token=add(token,length(vec2(rad-.835,z-.143))-.024,6.);
   token=add(token,length(vec2(rad-.91,z-.072))-.013,6.);
   vec2 a=p.xy;
   if(p.z<0.)a.x=-a.x;
   if(kind==7){
     float ring=abs(length(a-vec2(-.291,.277)*sign(a.y))-.144)-.036;
     vec2 v=vec2(.327,.483);
     float slash=length(a-v*clamp(dot(a,v)/dot(v,v),-1.,1.))-.044;
     token=add(token,max(min(ring,slash),abs(z-.155)-.022)-.024,5.);
   } else {
     a+=vec2(.13,.27);
     vec2 v=vec2(-.29,.31),w=vec2(.59,.61);
     float check=min(length(a-v*clamp(dot(a,v)/dot(v,v),0.,1.)),
                     length(a-w*clamp(dot(a,w)/dot(w,w),0.,1.)));
     token=add(token,max(check-.076,abs(z-.155)-.023)-.026,5.);
   }
   return token;
 }
 if(kind==6){
   // The status light also serves as the baton in the handoff.
   return vec2(length(p)-.95,1.);
 }
 if(kind==2){
   q.xy=mat2(.9,-.436,.436,.9)*q.xy;
   q.x=abs(q.x+join);
   float d=length(vec2(length(vec2(max(0.,q.x-.30),q.y))-.45,q.z))-.156;
   vec3 o=vec3(p.x*.9+p.y*.436,-p.x*.436+p.y*.9,p.z);
   o.x=abs(o.x-join);
   o.yz=mat2(.24,-.971,.971,.24)*o.yz;
   float b=length(vec2(length(vec2(max(0.,o.x-.30),o.y))-.45,o.z))-.156;
   return add(vec2(d,2),b,3);
 }
 if(kind==3){
   // Glazed squircle with the two extruded Relay slashes.
   float l=length(max(abs(p.xy)-.446,0.))-.48;
   float z=abs(p.z)-.26;
   float d=length(max(vec2(l,z),0.))+min(max(l,z),0.)-.074;
   q.x-=.6923*p.y;
   q.xy=abs(vec2(q.x+.2623,q.y-.139));
   float s=box(vec3(q.xy,p.z-.345),vec3(.1944,.361,.04),.019);
   q=p;q.x-=.6923*p.y;
   float b=box(vec3(q.x-.2623,q.y+.139,p.z-.345),vec3(.1944,.361,.04),.019);
   return add(vec2(d,4),min(b,s)*.74,5);
 }
 if(kind==4){
   // Rounded, extruded pointer.
   q.y=-q.y;
   vec2 a=vec2(-.56,-.63),b=vec2(.74,.13),c=vec2(.05,.25),d=vec2(-.17,.79);
   vec2 ab=b-a,bc=c-b,cd=d-c,da=a-d;
   float e=max(dot(q.xy-a,normalize(vec2(ab.y,-ab.x))),dot(q.xy-d,normalize(vec2(da.y,-da.x))));
   float f=min(dot(q.xy-b,normalize(vec2(bc.y,-bc.x))),dot(q.xy-c,normalize(vec2(cd.y,-cd.x))));
   vec2 v=vec2(max(e,f),abs(q.z)-.095);
   float t=length(max(v,0.))+min(max(v.x,v.y),0.)-.105;
   return vec2(t,abs(q.z)>.158?7.:5.);
 }
 q.x=abs(p.x);
 vec2 m=vec2(box(p,vec3(.91,.70,.59),.405),1.);
 // Inset bezel, curved glass, light pipes.
 vec3 v=p-vec3(0,0,.365);
 v.z+=p.x*p.x*.095+p.y*p.y*.15;
 m=add(m,box(v,vec3(.826,.532,.27),.26),6.);
 m=add(m,box(v,vec3(.792,.496,.29),.255),7.);
 vec3 a=vec3(q.x-.282,p.y+.002,v.z-.279);
 m=add(m,box(a,vec3(.068,.064+.112*blink,.028),.026),8.);
 // ear caps, headset groove, antenna
 m=add(m,box(q-vec3(.895,-.019,0),vec3(.139,.299,.27),.132),6.);
 m=add(m,box(q-vec3(.961,-.019,0),vec3(.119,.255,.229),.109),1.);
 m=add(m,box(q-vec3(1.054,-.019,0),vec3(.034,.146,.132),.031),5.);
 m=add(m,box(p-vec3(0,.774,0),vec3(.044,.15,.044),.033),6.);
 m=add(m,length(p-vec3(0,.97,0))-.127,1.);
 m=add(m,box(p-vec3(0,.69,0),vec3(.153,.032,.128),.032),6.);
 return m;
}
vec3 env(vec3 r){
 float u=r.y+.2*r.x;
 vec3 v=mix(vec3(.24,.25,.48),vec3(.94,.98,1.),smoothstep(-.12,.72,u));
 v+=1.7*vec3(.9,.94,1.)*smoothstep(.91,.96,dot(r,normalize(vec3(-.68,.82,.56))));
 v+=1.38*exp(-sq((u+.51)*14.))*vec3(.8,.67,1);
 v+=2.8*vec3(.9,.99,1.)*exp(-sq((r.x+.85)*21.))*smoothstep(-.3,.3,r.y);
 v+=1.95*exp(-sq((r.x-.81)*20.));
 v*=1.-.85*exp(-sq((u-.02)*6.));
 return v;
}
void main(){
 vec2 xy=(uv-.5)*vec2(aspect,-1.)*scale;
 vec3 ro=rot*vec3(0,0,6.4),rd=rot*normalize(vec3(xy,-6.4));
 float t=kind==2?3.35:4.64;
 vec3 p;vec2 h;
 for(int i=0;i<74;i++){
   p=ro+rd*t;h=scene(p);
   if(h.x<.00085||t>9.) break;
   t+=h.x*.91;
 }
 if(h.x>.003||t>9.)discard;
 vec2 k=vec2(.002,0);
 vec3 n=normalize(vec3(scene(p+k.xyy).x-scene(p-k.xyy).x,scene(p+k.yxy).x-scene(p-k.yxy).x,scene(p+k.yyx).x-scene(p-k.yyx).x));
 vec3 N=n*rot,R=reflect(rd,n)*rot;
 float f=pow(1.-clamp(dot(-rd,n),0.,1.),3.);
 float l=dot(N,normalize(vec3(-.54,.83,.52)));
 vec3 base=kind==0?vec3(.032,.365,1.):vec3(1.,.56,.026);
 if(kind==5)base=vec3(.05,.86,.58);
 if(kind==9)base=vec3(.58,.26,1.);
 if(kind==6)base=vec3(.052,.81,.22);
 if(kind==7 || kind==8)base=vec3(.017,.64,.37);
 if(h.y==4.||h.y==2.)base=vec3(.334,.221,.99);
 vec3 col=base*(.87+.23*l+.14*N.y)+.08*env(R);
 float gloss=pow(max(0.,dot(R,normalize(vec3(-.61,.57,.62)))),46.);
 col+=.72*gloss+.3*f+.39*smoothstep(1.9,2.8,env(R).r);
 if(h.y==3.||h.y==6.)col=env(R)*vec3(.72,.8,.98)+.06+f*.3;
 if(h.y==5.)col=vec3(.93,.955,1.)*(.925+.13*l)+.09*env(R);
 if((kind==7 || kind==8) && h.y==1.) {
   float band=exp(-sq((p.x-.53*p.y+R.x*1.42)*3.7));
   col*=.88+.14*p.y-.18*p.x;
   col+=vec3(.20,.25,.19)*band+.16*pow(length(p.xy),5.);
 }
 if(h.y==7.){
   col=vec3(.025,.029,.10)+.098*env(R)+.47*f+gloss*.65;
   if(kind!=4){
    col+=vec3(.08,.14,.27)*exp(-sq((abs(p.x)-.282)*7.)-sq(p.y*4.8));
    col+=.085*exp(-sq((p.y-.34+p.x*p.x*.21)*16.));
   }
 }
 if(h.y==8.)col=vec3(.84,.98,1.);
 if(h.y==2.)col+=env(R)*vec3(.115,.06,.17);
 if(kind==2)col*=.84+.16*smoothstep(.0,.36,length(p.xy));
 col+=vec3(.16,.27,.41)*pow(max(0.,dot(N,normalize(vec3(.72,.4,-.48)))),4.);
 frag=vec4(col,opacity);
}
