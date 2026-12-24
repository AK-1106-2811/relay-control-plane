#version 330
// Project the supplied artwork without re-typesetting the wordmark.
in vec2 uv;
out vec4 frag;
uniform sampler2D art;
uniform float reveal,opacity,icon;
void main() {
    vec2 pixel=mix(vec2(478.,408.)+uv*vec2(1090.,1232.),
                   vec2(684.,404.)+uv*vec2(666.,912.),icon);
    vec3 source=texture(art,pixel/2048.).rgb;
    float a=smoothstep(.13,.61,max(source.g,source.r));
    float d=pixel.y/2048.+.11*pixel.x/2048.;
    a*=1.-smoothstep(reveal-.05,reveal,d);
    frag=vec4(source,opacity*a);
}
