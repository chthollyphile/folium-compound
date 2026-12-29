// 牌身、倒影、接触阴影和景深。所有纹理只来自宿主封面或本地排字。
import { W, H, D, SIDE, ROWS } from './scene.mjs';

const head = `#version 300 es
precision highp float;
uniform vec3 target, right, up, back;
uniform vec4 view;
uniform float lift;
const vec3 size = vec3(${W}, ${H}, ${D});
const float side = ${SIDE}.0;
vec4 project(vec3 p) {
    vec3 v = p - target;
    float z = view.y - dot(v, back);
    vec2 xy = vec2(dot(v,right) / view.z, dot(v,up));
    return vec4(xy * (view.x*2.) + vec2(0.,view.w*2.*z), z*1.0008-.4, z);
}
float sq(float a) {return a*a;}
vec3 air(vec2 uv) {
    float light = exp(-3.0*sq(uv.x+0.04)-12.*sq(uv.y-.32));
    float glow = exp(-7.5*sq(uv.x-.95)-14.*sq(uv.y-.36));
    return vec3(.026,.053,.109) + vec3(.047,.118,.23)*light + vec3(.162,.085,.07)*glow;
}
`;

export const screen = head + `
out vec2 tex;
void main(){
    tex = vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
    gl_Position = vec4(tex*2.-1.,0.,1.);
}`;

export const floorFS = head + `
in vec2 tex;
out vec4 frag;
void main() {
    vec2 q = (tex - vec2(.5,.5+view.w)) * vec2(view.z,1.)/view.x;
    vec3 dir = q.x*right+q.y*up-back;
    vec3 eye = target + back*view.y;
    vec3 hit = eye - dir*eye.y/min(dir.y,-.0001);
    vec3 p = hit-target;
    float far = max(-dot(p,back),0.);
    float left = exp(-sq((dot(p,right)+3.6)*.15)-sq((p.z+1.6)*.23));
    float rt = exp(-sq((dot(p,right)-3.9)*.17)-sq((p.z+1.7)*.23));
    float key = exp(-dot(p.xz,p.xz)*.048);
    vec3 ink = vec3(.035,.077,.151) + vec3(.072,.198,.334)*left
               + vec3(.268,.128,.084)*rt + vec3(.089,.097,.138)*key;
    ink=mix(ink,air(tex),smoothstep(2.,13.,far));
    vec2 radial = (tex-.5)*vec2(view.z,1.)/min(1.,view.z);
    vec3 felt = vec3(.018,.035,.079)+vec3(.071,.115,.184)*exp(-2.9*dot(radial+vec2(.25,-.12),radial+vec2(.25,-.12)));
    felt += vec3(.058,.026,.019)*exp(-6.*dot(radial-vec2(.44,.24),radial-vec2(.44,.24)));
    frag=vec4(mix(ink,felt,lift),0.);
}`;

const attributes = `
layout(location=2) in vec4 base;
layout(location=3) in vec4 move;
layout(location=4) in vec4 data;
layout(location=5) in vec4 customInk;
`;

export const shadowVS = head + attributes + `
out vec2 coord;
out vec4 plane;
void main(){
    vec2 q = vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.;
    vec2 F = base.zw;
    vec2 B = vec2(-F.y,F.x);
    vec2 pos = q*vec2(4.8,3.4) + vec2(1.,.45);
    coord = pos;
    plane = vec4(move.xy, data.w, dot(F,vec2(.68,.75)));
    vec2 ground = base.xy + pos.x*F + pos.y*B;
    gl_Position = project(vec3(ground.x,.0,ground.y));
}`;
export const shadowFS = head + `
in vec2 coord;
in vec4 plane;
out vec4 frag;
float box(vec2 p,vec2 radius,float blur) {
    vec2 d=abs(p)-radius;
    return exp(-dot(max(d,0.),max(d,0.))/(blur*blur));
}
void main(){
    float s=plane.x, c=plane.y;
    float ext=s*size.y;
    vec2 middle=coord-vec2((ext-size.z*c)*.5,0.);
    float contact=box(middle,vec2((ext+size.z*c)*.5,.46),.14+.14*s);
    float ambient=box(middle,vec2(ext*.47,.43),.48);
    vec2 shadowRay=vec2(ext+c*size.y*plane.w,c*size.y*.73);
    float v=clamp(dot(coord,shadowRay)/max(.01,dot(shadowRay,shadowRay)),0.,1.);
    vec2 d=coord-shadowRay*v;
    float shade=box(d,vec2(.15,.39),.13+.37*v)*(.66-.28*v);
    float a=1.-(1.-contact*.71)*(1.-ambient*.4)*(1.-shade);
    frag=vec4(.007,.016,.039,a*plane.z);
}`;

export const tileVS = head + attributes + `
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
uniform bool mirror;
out vec3 local, norm, world;
flat out vec4 material;
flat out vec4 face, tint;
out vec2 uv, screenPos;
void main() {
    vec3 F=vec3(base.z,0.,base.w);
    vec3 B=vec3(-F.z,0.,F.x);
    vec3 Y=vec3(0.,1.,0.);
    vec3 V=F*move.x+Y*move.y;
    vec3 N=-F*move.y+Y*move.x;
    mat3 axis=mat3(B,V,N);
    vec3 p=vertex+vec3(0.,size.y*.5,size.z*.5);
    if(move.w >= 0.){
        float lock=smoothstep(.97,1.,move.x);
        p.x*=mix(1.,side/(${ROWS}.0*size.x),lock);
        p.y*=mix(1.,2./size.y,lock);
    }
    world=axis*p+vec3(base.x,0.,base.y);
    norm=axis*normal;
    local=vertex;
    uv=(base.xy+vec2(p.y,p.x+side*.5))/side;
    material=data;
    face=move;
    tint=customInk;
    vec3 image=world;
    if (mirror) image.y=-image.y;
    gl_Position=project(image);
    screenPos=gl_Position.xy/gl_Position.w*.5+.5;
}`;

export const tileFS = head + `
in vec3 local,norm,world;
flat in vec4 material,face,tint;
in vec2 uv,screenPos;
out vec4 frag;
uniform sampler2D cover;
uniform sampler2D letters;
uniform bool mirror;
float pips(vec2 p, float n){
    float d=1.;
    if (n==1. || n==3. || n==5.) d=length(p);
    if (n>=2.) d=min(d,min(length(p-vec2(.211,.213)),length(p+vec2(.211,.213))));
    if (n>=4.) d=min(d,min(length(p-vec2(.211,-.213)),length(p+vec2(.211,-.213))));
    if (n==6.) d=min(d,length(vec2(abs(p.x)-.211,p.y)));
    return d-(n==1.?.097:.068);
}
void main() {
    vec3 N=normalize(norm);
    vec3 V=normalize(target + back*view.y - world);
    vec3 L=normalize(vec3(-.87,1.22,-.53));
    float age=face.x;
    float board=step(0.,face.w);
    float reveal=board*smoothstep(.24,.975,age);
    float highlight=material.z;
    float blue=material.y == 1. ? 1. : 0.;
    float red=max(highlight,material.y==2. ? 1. : 0.);
    float dark=board==1. ? blue : max(blue,smoothstep(.16,.44,age));
    vec3 bone=mix(vec3(.985,.937,.834),vec3(.093,.235,.437),dark);
    vec3 paint=mix(bone,vec3(1.,.293,.114),red);
    vec3 ink=mix(vec3(.044,.083,.167),vec3(1.,.945,.783),max(dark,red));
    bool keyed=abs(tint.a)>.5;
    if(keyed) {
        vec3 contrast=tint.a>0. ? vec3(.044,.103,.199) : vec3(1.,.951,.847);
        paint=mix(contrast,tint.rgb,highlight);
        ink=highlight>.54 ? contrast : tint.rgb;
    }
    float front=smoothstep(.11,.144,local.z);
    float border=abs(abs(local.z)-size.z*.5);
    float mark=0.;
    float rim=0.;
    vec2 cell=vec2(local.x, abs(local.y)-.485);
    float id=face.z;
    float n=1.+mod(local.y>0.?id:id*5.+2.,6.);
    float sd=pips(cell,n);
    float aa=max(.002,fwidth(sd)*.64);
    float dotMark=1.-smoothstep(-aa,aa,sd);
    float edge=1.-smoothstep(.001,.009+aa,abs(sd-.003));
    if(material.x>=0. && local.y>0. && local.z>0.){
        vec2 p=(vec2(local.x,-local.y+.485)/.958+.5);
        vec2 tile=vec2(mod(material.x,8.),floor(material.x/8.));
        float glyph=texture(letters,(tile+clamp(p,.001,.999))/8.).a;
        dotMark=glyph;
        edge=0.;
    }
    float cut=max(abs(local.y)-.009,abs(local.x)-.43);
    float line=1.-smoothstep(-.004,.004+fwidth(local.y)*.6,cut);
    mark=(max(dotMark,line*.86))*front;
    rim=edge*front;
    vec3 base=mix(paint,ink,mark);
    float lambert=max(dot(N,L),0.);
    float high=max(N.y,0.);
    float bounce=max(0.,N.z);
    float facing=clamp(dot(N,V),0.,1.);
    vec3 diffuse = vec3(.456,.531,.68) + vec3(.61,.55,.414)*lambert + vec3(.107,.103,.111)*high;
    diffuse += vec3(.105,.122,.144)*bounce;
    vec3 col=base*diffuse;
    float fresnel=pow(1.-facing,3.);
    float spec=pow(max(dot(N,normalize(L+V)),0.),65.);
    vec3 R=reflect(-V,N);
    float strip=pow(max(0.,dot(R,normalize(vec3(.11,.51,-.86)))),15.);
    float amber=pow(max(0.,dot(R,normalize(vec3(.77,.61,.15)))),30.);
    col += (vec3(.29,.39,.55)*(fresnel*.67+strip*.65)+vec3(1.,.75,.47)*(spec*.55+amber*.47))*(1.-mark*.9);
    col+=vec3(.16,.21,.22)*rim;
    if (keyed && highlight<.54 && local.y>.05) col=mix(col,tint.rgb,mark);
    float pin=(1.-smoothstep(.026,.036,length(local.xy)))*front;
    col=mix(col,vec3(.87,.6,.28),pin);
    float low=smoothstep(.0,.72,world.y);
    col*=mix(.58,1.,low);
    col*=1.-.22*(1.-board)*smoothstep(.41,.97,age)*smoothstep(.12,.94,local.y);
    if (board>.5){
        vec3 art=texture(cover,uv).rgb;
        float bevel=smoothstep(.0,.021,border);
        float crest=max(0.,N.y);
        vec3 image=art*(.78+.22*crest)+vec3(.06,.069,.084)*bevel*lambert;
        vec2 dist = size.xy*.5-abs(local.xy);
        float gap = min(dist.x,dist.y);
        float grout = 1. - smoothstep(.005,.037+min(.028,fwidth(gap)),gap);
        image = mix(image,image*.62 + vec3(.026,.031,.047),grout);
        col=mix(col,image,reveal);
    }
    float depth=-dot(world-target,back);
    float blur=smoothstep(.85,5.75,abs(depth))*(1.-lift);
    float fog=smoothstep(2.5,10.,depth)*(1.-lift);
    col=mix(col,air(screenPos),fog*.89);
    if(mirror) {
        float alpha=(1.-smoothstep(.0,1.42,world.y))*.15*(1.-lift)*(1.-fog);
        frag=vec4(col,alpha*material.w);
    } else {
        // 控制出画边缘的柔和过渡，同时保留景深给后处理。
        col=mix(air(screenPos),col,material.w);
        frag=vec4(col,blur);
    }
}`;

export const finishFS = head + `
in vec2 tex;
out vec4 frag;
uniform sampler2D source;
float noise(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
void main(){
    vec4 sample0=texture(source,tex);
    vec3 col=sample0.rgb;
    float n=noise(gl_FragCoord.xy);
    vec2 d=tex-.5;
    float peripheral=smoothstep(.32,.69,length(d*vec2(.94,1.16)));
    float blur=max(sample0.a*1.12,peripheral*.57)*(1.-lift);
    blur=max(blur,(1.-smoothstep(.0,.29,tex.y))*(1.-lift)*.48);
    if(blur>.055){
        vec2 v=vec2(cos(n*6.28),sin(n*6.28));
        vec2 scale=vec2(1./view.z,1.)*.011*blur;
        for(int i=1;i<=16;i++) {
            v=mat2(-.73737,.67549,-.67549,-.73737)*v;
            col+=texture(source,tex+scale*v*sqrt(float(i)/16.)).rgb;
        }
        col/=17.;
    }
    float top=smoothstep(.51,.86,tex.y)*(1.-lift);
    col=mix(col,vec3(.023,.045,.088),top*.78);
    col=col*(1.-.39*dot(d,d));
    col+=vec3((n-.5)*.018);
    frag=vec4(col,1.);
}`;
