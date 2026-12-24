#version 330
in vec2 uv;
out vec4 frag;
uniform float tm,deep,speed,flare;
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float sq(float x){return x*x;}
void main(){
 vec2 p=uv*2.-1.;
 float t=tm*.52;
 float v=sin(t+p.x*2.+p.y*.8)*.5+.5;
 vec3 ice=mix(vec3(.67,.794,1.),vec3(.82,.748,1.),.5+.5*p.x);
 vec3 bright=mix(ice,vec3(.985,.986,1.),.15+.78*exp(-dot(p,p)*1.55));
 vec3 dark=mix(vec3(.14,.15,.76),vec3(.46,.19,.94),.5+.5*p.x);
 dark=mix(dark,vec3(.145,.65,1.),.77*exp(-sq((p.y+.67)*1.45)-sq((p.x+.59)*.94)));
 dark+=vec3(.24,.18,.33)*exp(-dot(p,p)*1.45);
 vec3 col=mix(bright,dark,deep);
 // Broad silk folds sweep diagonally under the floating workspace.
 for(int i=0;i<5;i++){
   float a=float(i);
   float q=p.y+(.5+.07*a)*p.x+.18*sin(p.x*2.4+t+.32*a)+.22*cos(.74*t+.55*a);
   float s=q+1.21-.61*a;
   float h=exp(-abs(s)*(s>0.?16.:4.));
   col+=h*vec3(.082,.106,.107)*(.48+deep*.52)*(.23+.77*abs(p.x));
   col+=vec3(.07,.06,.12)*exp(-abs(s)*580.)*abs(p.x);
   col-=vec3(.043,.052,.005)*exp(-abs(s-.09)*9.)*abs(p.x);
 }
 vec2 q=p*vec2(1.78,1.);
 float r=length(q);
 if(r>.02){
  float a=atan(q.y,q.x);
  float row=floor(a*118.);
  float ran=hash(vec2(row,17));
  float streak=pow(max(0.,cos(a*741.415)),26.)*pow(fract(log(r)*.6-t*(.3+ran*.6)+ran*16.),6.);
  col+=streak*speed*.51*smoothstep(.14,1.1,r);
 }
 vec2 pos=q*9.+vec2(.82*t,.35*t);
 float m=hash(floor(pos));
 col+=.25*exp(-sq(length(fract(pos)-.5)*48.)) * step(.67,m)*(.6+.4*sin(m*311.+3.*t));
 col+=flare*exp(-dot(q,q)*1.4);
 col+=(hash(gl_FragCoord.xy+floor(tm*24.))-.5)*.011;
 frag=vec4(col,1.);
}
