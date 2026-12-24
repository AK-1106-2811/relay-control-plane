#version 330
in vec2 uv;
out vec4 frag;
uniform float journey, opacity, bend;
uniform vec3 tint;
void main(){
    float x=clamp((uv.x-.06)/.88,0.,1.);
    float center=.5+bend*(smoothstep(.25,.75,x)-.5);
    float d=length(vec2((uv.x-.06-x*.88)*3.2,uv.y-center));
    float light=exp(-pow(abs(x-journey)*5.,2.));
    float wire=.27+.66*(1.-smoothstep(journey-.03,journey+.02,x));
    float ring=length(vec2(min(x,1.-x)*2.816+abs(uv.x-.06-x*.88)*3.2,uv.y-center));
    float alpha=(1.-smoothstep(.010,.014,d))*wire
              +.28*exp(-27.*d)*light
              +1.-smoothstep(.008,.012,abs(ring-.042));
    vec3 col=mix(tint,vec3(1.),light*.66);
    frag=vec4(col,min(1.,alpha)*opacity);
}
