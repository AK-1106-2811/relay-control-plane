#version 330
// Refracted arcs of light. Each band travels at a different speed and focal depth.
in vec2 uv;
out vec4 frag;
uniform float tm,light,warm,drive,energy,finish;
float bell(float d){return exp(-d*d);}
void main(){
 vec2 p=(uv-.5)*vec2(1.778,1.);
 float t=tm*.44;
 float h=sin(t*.52+1.35*p.x);
 vec2 q=p+vec2(.16*sin(.42*t),.086*h);
 float sky=.5+.46*sin(t*.81-p.x*2.33+p.y*2.8);
 vec3 deep=mix(vec3(.044,.044,.19),vec3(.006,.132,.163),sky);
 vec3 day=mix(vec3(.51,.72,1.),vec3(.44,.962,.864),sky);
 day=mix(day,vec3(.99,.991,1.),.86*bell((p.y-.07)*2.1)*bell(q.x*.86));
 vec3 col=mix(deep,day,light);
 col=mix(col,mix(vec3(.11,.054,.174),vec3(.30,.088,.173),sky),warm);
 for(int i=0;i<4;i++){
  float n=float(i),sg=1.-2.*mod(n,2.);
  vec2 a=q*sg;
  float x=a.x+.145*drive;
  float y=a.y+.316-.19*sin(2.46*x+.66*t+n*1.53)-.126*sin(4.1*x-.4*t+n);
  y+=.065*n+.10*finish;
  float k=1.+.61*sin(3.82*x+t*.48+n*2.);
  float u=y*k;
  vec3 tint=mix(vec3(.385,.26,1.),vec3(.013,.98,.66),.52+.46*sin(n+2.9*x-t*.4));
  tint=mix(tint,mix(vec3(.99,.212,.37),vec3(1.,.61,.17),sky),warm);
  tint=mix(tint,vec3(.15,.96,.57),finish*.80);
  float focus=.52+.48*cos(n*1.72+x*3.+t);
  float sheen=bell((u+.094)*7.)*.39+bell(u*34.)*.32+bell(u*179.)*.33;
  float line=.5+.5*cos(410.*u+390.*u*u);
  sheen+=pow(line,4.)*.29*bell((u+.072)*9.)*smoothstep(.002,.12,-u)*focus;
  float mixv=.35+.65*clamp(length(p)*1.46,0.,1.);
  col+=sheen*tint*mixv*(.39+focus*.44)*(1.-light*.75)*(1.-finish*.37);
  col=mix(col,tint,.35*light*bell((u+.11)*6.)*focus*mixv);
  col+=light*vec3(.20,.215,.19)*bell(u*24.)*mixv;
 }
 vec2 dir=p*vec2(1.,1.15);
 float an=atan(dir.y,dir.x),rr=length(dir);
 float sector=floor(an*59.);
 float seed=fract(sin(sector*11.131)*4392.832);
 float z=fract(rr*.93-drive*1.23+seed);
 float ray=(1.-smoothstep(.0,.048,abs(fract(an*59.)-.5)))*bell((z-.46)*9.);
 col+=ray*smoothstep(.16,.79,rr)*energy*vec3(.43,.69,.84);
 col+=.039*energy*bell(length(p)*2.1);
 col*=1.-.49*finish*bell(length(p)*1.64);
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 frag=vec4(col+(grain-.5)*.016,1.);
}
