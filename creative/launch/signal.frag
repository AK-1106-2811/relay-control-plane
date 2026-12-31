#version 330
// A moving field of optical fibres beneath the workspace.
in vec2 uv;
out vec4 frag;
uniform float tm, daylight, energy, sweep, finale;
float hash(vec2 p) {
    vec3 a=fract(p.xyx*.1031);
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
}
float square(float v) { return v*v; }
void main(){
    vec2 p=(uv-.5)*vec2(1.778,1.);
    float t=tm*.55;
    vec3 mint=vec3(.11,1.,.57);
    float x=p.x+.27*sin(p.y*2.+t);
    float halo=exp(-square((p.y-.12*sin(3.*x-t))*2.8)-square(x*.98));
    vec3 dark=vec3(.024,.039,.059)+halo*vec3(.025,.087,.097);
    dark+=vec3(.012,.125,.09)*exp(-square((p.y+.32)*3.)-square((p.x-.6)*2.25));
    dark+=vec3(.045,.066,.12)*exp(-square((p.y-.35)*3.)-square((p.x+.38)*1.8));
    vec3 light=mix(vec3(.754,.835,.993),vec3(.756,.995,.888),uv.x);
    light=mix(light,vec3(.987,.997,1.),halo*.90);
    vec3 col=mix(dark,light,daylight);
    float r=length(p);
    float angle=atan(p.y,p.x);
    float grid=length(fract((p+vec2(.02*t,0.))*24.)-.5);
    col+=(.045-.071*daylight)*(1.-smoothstep(.012,.045,grid))*smoothstep(.18,.69,r);
    for(int j=0;j<2;j++){
        float side=j==0?-1.:1.;
        float c=p.y+side*(.35+.11*sin(3.*p.x+side*t)+.04*cos(6.*p.x-t));
        float u=c/(.010+.0035*sin(p.x*4.+t*side));
        float env=exp(-square(u/14.));
        float glint=exp(-square((p.x-.72*sin(t*1.2+side))/.23));
        float stripe=pow(.5+.5*cos(6.283*u),3.)*(1.-smoothstep(.26,.48,fwidth(u)));
        float intensity=(.34+.66*glint)*(.24+.76*stripe)*env;
        col+=intensity*mix(mix(mint,vec3(.24,.49,1.),.48+.46*side),vec3(.36),daylight)*(.44+.42*energy);
    }
    // Radial streaks track direction of the camera move.
    float span=floor(angle*96.);
    float h=hash(vec2(span,4.));
    float line=pow(.5+.5*cos(angle*603.185),19.);
    float tail=pow(fract(log(max(.001,r))*.69+h*29.-sweep*(.7+.33*h)),5.);
    col+=line*tail*energy*smoothstep(.11,.62,r)*vec3(.41,.74,.74);
    float glow=exp(-square(p.x*2.)-square(p.y*3.));
    col+=glow*vec3(.12,.25,.18)*energy;
    col=mix(col,vec3(.054,.071,.096)+vec3(.008,.066,.029)*exp(-square((p.x+.52)*2.9)-square((p.y-.04)*2.4)),finale*.94);
    col+=(hash(gl_FragCoord.xy+floor(tm*24.))-.5)*.009;
    frag=vec4(col,1.);
}
