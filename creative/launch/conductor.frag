#version 330
// A softly illuminated cyclorama. Screen-space dither keeps pastel gradients smooth.
in vec2 uv;
out vec4 frag;
uniform float tm,day,heat,drive,speed,ending;
uniform bool clean;
float ga(float a){return exp(-a*a);}
void main(){
 vec2 p=(uv-.5)*vec2(1.77778,1.);
 float t=tm*.49;
 vec2 q=p+vec2(.2*cos(t),.23*sin(t*.61));
 float u=.5+.5*sin(p.x*3.2+1.8*p.y+t*.86);
 vec3 zone=mix(vec3(.29,.18,1.),vec3(.0,.94,.67),u);
 zone=mix(zone,vec3(1.,.32,.045),heat);
 vec3 col=vec3(.019,.034,.077)+.19*zone*ga(length(p)*1.9);
 col+=zone*(.16*ga((q.y+.33)*4.)+.17*ga(length(q+vec2(.42,-.13))*2.5));
 col=mix(col,vec3(.78,.856,1.)+vec3(.22,.13,.006)*ga(length(q)*1.62)
      +vec3(.02,.115,.012)*u-.16*vec3(.3,.5,0.)*length(p),day);
 if(!clean) for(int j=0;j<3;j++){
  float i=float(j),x=p.x*(j==1?-1.:1.);
  float h=p.y-.47-.106*i+.24*cos(x*2.8+t*.82+i*1.63);
  vec3 tint=mix(zone,vec3(.31,.63,1.),day);
  col+=tint*(.21*ga(h*7.)+.065*ga(47.*h))*(1.-day*.72);
 }
 vec2 v=p+vec2(.24*sin(.34*t),.12*cos(t));
 float angle=atan(v.y,v.x);
 float band=fract(sin(floor(angle*71.)*.133)*9317.381);
 float r=length(v);
 float ray=ga((fract(angle*71.)-.5)*37.)*ga((fract(r*.71-drive+band)-.5)*12.);
 col+=speed*ray*vec3(.48,.78,.95)*smoothstep(.12,.8,r);
 col=mix(col,col*.48+vec3(.01,.028,.025),ending);
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 frag=vec4(col+(grain-.5)*.017,1.);
}
