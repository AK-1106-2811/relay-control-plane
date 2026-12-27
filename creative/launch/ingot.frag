#version 330
// A beveled extrusion of the owner's logo. Red is distance, green is the enamel mask.
in vec2 uv;
out vec4 frag;
uniform sampler2D stamp;
uniform mat3 pose;
uniform float opacity,gleam;
vec2 field(vec2 p){
 vec2 tc=p/vec2(1.5,2.)+.5;
 vec2 a=textureLod(stamp,clamp(tc,0.,1.),0.).rg;
 a.r+=length(max(abs(p)-vec2(.75,1.),0.));
 return a;
}
float map(vec3 p){
 vec2 v=vec2(field(p.xy).r,abs(p.z)-.117)+.018;
 return length(max(v,0.))+min(max(v.x,v.y),0.)-.018;
}
void main(){
 vec3 ro=pose*vec3(0.,0.,5.8);
 vec3 rd=pose*normalize(vec3((uv-.5)*2.86,-5.8));
 float t=4.42;vec3 p;float d;
 for(int i=0;i<78;i++){
    p=ro+t*rd;d=map(p);if(d<.00065||t>7.2)break;
    t+=.84*d;
 }
 if(d>.002||t>7.2)discard;
 vec2 k=vec2(.0024,0.);
 vec3 n=normalize(vec3(map(p+k.xyy)-map(p-k.xyy),map(p+k.yxy)-map(p-k.yxy),map(p+k.yyx)-map(p-k.yyx)));
 vec3 R=reflect(rd,n)*pose;
 float f=1.-abs(dot(n,rd));
 float v=R.y+.36*R.x+.32*p.y+.36*gleam;
 float stripe=pow(.5+.5*cos(14.*v),4.);
 vec3 steel=mix(vec3(.085,.148,.234),vec3(.96,.99,1.),stripe);
 steel+=vec3(.06,.47,.31)*pow(.5+.5*sin(v*8.),4.);
 vec3 c=mix(steel,vec3(.91,.95,1.)+.06*stripe-.061*p.y,smoothstep(.69,.97,abs(n.z)));
 if(field(p.xy).g>.5)c=c*vec3(.15,.96,.51)+.26*pow(stripe,8.);
 c+=.28*f+.31*exp(-pow(abs((p.x+.45*p.y-gleam)*4.),2.));
 frag=vec4(c,opacity);
}
