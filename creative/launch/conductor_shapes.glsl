// Add the message, warning and key hardware to the shared studio.
if(kind==10){
    vec2 hit=vec2(box(p-vec3(0.,.115,0.),vec3(.956,.678,.312),.293),1.);
    vec3 tail=p-vec3(-.45,-.542,0.);
    tail.xy=mat2(.866,.5,-.5,.866)*tail.xy;
    hit=add(hit,box(tail,vec3(.147,.31,.132),.109),1.);
    vec3 dots=p-vec3(.423*clamp(round(p.x/.423),-1.,1.),.101,.313);
    hit=add(hit,length(dots)-(.115+.034*sin(8.*join+6.*p.x)),5.);
    return hit;
}
if(kind==11){
    vec2 hit=vec2(box(p+vec3(0.,.297,0.),vec3(.756,.57,.31),.179),1.);
    vec3 arch=p-vec3(0.,.482+.42*join,0.);
    arch.x=abs(arch.x);
    float hoop=arch.y>0.?abs(length(arch.xy)-.47):
        length(vec2(arch.x-.47,max(-arch.y-.467,0.)));
    hit=add(hit,length(vec2(hoop,arch.z))-.112,6.);
    hit=add(hit,length(vec3(p.xy,abs(p.z))+vec3(.0,.227,-.295))-.154,7.);
    hit=add(hit,box(vec3(p.xy,abs(p.z))+vec3(.0,.397,-.299),vec3(.069,.175,.046),.045),7.);
    return hit;
}
if(kind==12){
    // Rounded enamel triangular caution sign with machined shoulders.
    vec2 a=vec2(abs(p.x),p.y+.222);
    float l=max(-a.y-.41,dot(a,vec2(.8660254,.5))-.41);
    vec2 u=vec2(l,abs(p.z)-.115);
    float rim=length(max(u,0.))+min(max(u.x,u.y),0.)-.104;
    vec2 hit=vec2(rim,abs(p.z)>.155?1.:6.);
    hit=add(hit,box(p-vec3(0.,.104,.21),vec3(.079,.27,.048),.047),7.);
    hit=add(hit,length(p-vec3(.0,-.385,.19))-.104,7.);
    return hit;
}
