#version 300 es
precision highp float; precision highp int;
uniform vec2 uR; uniform float uS, uT, uBase;
#define PI 3.14159265
#define TAU 6.2831853
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(ivec2 p,int k){ return vec3(pcg(uvec3(uint(p.x),uint(p.y),uint(k)))>>8u)/16777216.; }
vec3 h33(ivec3 p){ return vec3(pcg(uvec3(p))>>8u)/16777216.; }
float vn(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); ivec2 c=ivec2(i);
  return mix(mix(h3(c,0).x,h3(c+ivec2(1,0),0).x,f.x),mix(h3(c+ivec2(0,1),0).x,h3(c+ivec2(1,1),0).x,f.x),f.y); }
const mat2 RM=mat2(.8,.6,-.6,.8);
float fbm(vec2 p,int n){ float a=.5,s=0.,w=0.; for(int i=0;i<n;i++){ s+=a*vn(p); w+=a; a*=.5; p=RM*p*2.03+17.3; } return s/w; }
float vis(float px,float taille){ return smoothstep(.5,2.2,taille/px); }          // un détail s'efface quand il devient plus petit qu'un pixel
float trait(float d,float w,float px){ float W=max(w,px*.8); return (1.-smoothstep(W-px*.7,W+px*.7,abs(d)))*min(1.,w/W); }
float plein(float d,float px){ return 1.-smoothstep(-px*.7,px*.7,d); }
float segm(vec2 p,vec2 a,vec2 b){ vec2 u=p-a,v=b-a; return length(u-v*clamp(dot(u,v)/dot(v,v),0.,1.)); }
// Laiton : lumière haute à gauche, reflets d'environnement chauds, une pointe de bleu nuit dans l'ombre.
vec3 laiton(vec3 n,float br){
  vec3 l=normalize(vec3(-.45,.62,.64)),h=normalize(l+vec3(0,0,1));
  float d=clamp(dot(n,l),0.,1.),sp=pow(clamp(dot(n,h),0.,1.),48.),env=.5+.5*sin(n.y*4.2+n.x*2.6+br*1.4);
  vec3 c=mix(vec3(.105,.062,.045),vec3(.66,.44,.19),smoothstep(.12,1.,d));
  c+=vec3(.30,.20,.08)*env*env*.55; c+=vec3(1.,.87,.60)*sp*.75; c+=vec3(.045,.055,.095)*clamp(-n.x*.6-n.y*.8+.1,0.,1.);
  return c*(.90+.2*br);
}
