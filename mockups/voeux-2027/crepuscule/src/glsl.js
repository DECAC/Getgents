/* Morceaux de shaders partagés : bruit, ciel, lumière, ombres, air. Tout le monde s'éclaire avec les mêmes règles. */
export const BRUIT = /* glsl */`
uint hu(uvec2 q){ q*=uvec2(1597334673u,3812015801u); uint n=(q.x^q.y)*1597334673u; n^=n>>15; n*=2246822519u; n^=n>>13; return n; }
float h2(ivec2 p){ return float(hu(uvec2(p)))*(1./4294967295.); }
float h2f(vec2 p){ return h2(ivec2(floor(p))); }
vec3 bruitd(vec2 x){ ivec2 p=ivec2(floor(x)); vec2 w=fract(x),u=w*w*w*(w*(w*6.-15.)+10.),du=30.*w*w*(w*(w-2.)+1.); float a=h2(p),b=h2(p+ivec2(1,0)),c=h2(p+ivec2(0,1)),d=h2(p+ivec2(1,1)),k=a-b-c+d; return vec3(a+(b-a)*u.x+(c-a)*u.y+k*u.x*u.y, du*vec2(b-a+k*u.y,c-a+k*u.x)); }
float bruit(vec2 x){ ivec2 p=ivec2(floor(x)); vec2 w=fract(x),u=w*w*(3.-2.*w); return mix(mix(h2(p),h2(p+ivec2(1,0)),u.x),mix(h2(p+ivec2(0,1)),h2(p+ivec2(1,1)),u.x),u.y); }
const mat2 TOUR=mat2(.8,-.6,.6,.8);
float fbm(vec2 p,int n){ float a=0.,b=.5; for(int i=0;i<n;i++){ a+=b*bruit(p); p=TOUR*p*2.03+17.3; b*=.5; } return a; }
`;
/* Atmosphère : diffusion simple, calculée une fois puis rangée dans une image du ciel. */
export const ATMO = /* glsl */`
const float RT=6371e3,RA=6431e3; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6); const float BM=9e-6; const vec3 BO=vec3(.65e-6,1.881e-6,.085e-6);
float bord(vec3 o,vec3 d,float R){ float b=dot(o,d),c=dot(o,o)-R*R; return -b+sqrt(max(b*b-c,0.)); }
vec3 epaisseur(vec3 o,vec3 d){ float L=bord(o,d,RA)/10.; vec3 s=vec3(0.); for(int i=0;i<10;i++){ float h=length(o+d*L*(float(i)+.5))-RT; h=max(h,0.); s+=vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.))*L; } return s; }
vec3 trans(vec3 e){ return exp(-(BR*e.x+BM*1.1*e.y+BO*e.z)); }
vec3 atmosphere(vec3 d,vec3 l){ vec3 o=vec3(0.,RT+900.,0.); d.y=max(d.y,.0015); d=normalize(d); float L=bord(o,d,RA),t=0.; vec3 r=vec3(0.),m=vec3(0.),e=vec3(0.); const int N=28; for(int i=0;i<N;i++){ float a=float(i)/float(N),b=float(i+1)/float(N); float t0=a*a*L,t1=b*b*L,dt=t1-t0; vec3 p=o+d*(t0+t1)*.5; float h=max(length(p)-RT,0.); vec3 q=vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.))*dt; e+=q; vec3 T=trans(e-q*.5+epaisseur(p,l)); r+=T*q.x; m+=T*q.y; }
 float c=dot(d,l),g=.78; float pr=.0597*(1.+c*c),pm=.1194*(1.-g*g)*(1.+c*c)/((2.+g*g)*pow(max(1.+g*g-2.*g*c,1e-4),1.5)); vec3 ms=r*BR*.055+m*BM*.03; return (r*BR*pr+m*BM*pm+ms)*20.; }
`;
export const CIELUV = /* glsl */`
vec2 cielUV(vec3 d){ return vec2(atan(d.x,-d.z)/6.2831853+.5, sqrt(clamp(asin(clamp(d.y,-1.,1.))/1.5707963,0.,1.))); }
vec3 cielDir(vec2 u){ float a=(u.x-.5)*6.2831853,e=u.y*u.y*1.5707963; return vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e)); }
`;
/* Lumière commune : soleil, voûte (harmoniques sphériques), ombres en trois cascades, ombre portée des montagnes, air. */
export const LUMIERE = /* glsl */`
uniform vec3 uSol,uSolC,uCam; uniform vec3 uSH[9]; uniform sampler2D uCielF; uniform sampler2D uO0,uO1,uO2; uniform mat4 uM0,uM1,uM2; uniform sampler2D uPre,uLoin; uniform vec4 uPreB,uLoinB; uniform float uT,uAir;
${CIELUV}
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 voute(vec3 n){ vec3 c=uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)+uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y); return max(c,vec3(0.)); }
float pcf(sampler2D s,vec3 q,float r,float b,float a){ float o=0.; vec2 t=r/vec2(textureSize(s,0)); for(int i=0;i<NOMBRE;i++){ float k=(float(i)+.5)/float(NOMBRE),R=sqrt(k),A=float(i)*2.39996+a; o+=step(q.z-b,textureLod(s,q.xy+vec2(cos(A),sin(A))*R*t,0.).r); } return o/float(NOMBRE); }
vec4 cuit(vec2 p){ vec2 a=(p-uPreB.xy)/uPreB.zw,b=(p-uLoinB.xy)/uLoinB.zw; vec2 e=abs(a-.5); float k=smoothstep(.48,.44,max(e.x,e.y)); vec4 l=texture(uLoin,b); return k>0.?mix(l,texture(uPre,a),k):l; }
float ombre(vec3 p,vec3 n,float relief){ 
#ifdef FIXE
float a=0.;
#else
float a=ign(gl_FragCoord.xy)*6.2831853;
#endif
float o=relief>.5?cuit(p.xz).z:1.;
 vec3 q=(uM0*vec4(p+n*.012,1.)).xyz; vec3 e=abs(q-.5); if(max(e.x,max(e.y,e.z))<.47) return o*pcf(uO0,q,3.2,.0008,a);
 q=(uM1*vec4(p+n*.05,1.)).xyz; e=abs(q-.5); if(max(e.x,max(e.y,e.z))<.48) return o*pcf(uO1,q,2.6,.0009,a);
 q=(uM2*vec4(p+n*.25,1.)).xyz; e=abs(q-.5); float m=max(e.x,max(e.y,e.z)); if(m<.5) return o*mix(1.,pcf(uO2,q,2.2,.0012,a),smoothstep(.5,.44,m)); return o; }
vec3 lointain(vec3 c,vec3 p){ vec3 v=p-uCam; float d=length(v); vec3 w=v/d; float hb=max(uCam.y+460.,0.),hs=700.; float dy=v.y; float k=abs(dy)>1.?(1.-exp(-dy/hs))/(dy/hs):1.; float od=uAir*exp(-hb/hs)*k*d; vec3 T=exp(-od*vec3(.75,1.,1.42)); vec3 h=normalize(vec3(w.x,max(w.y,.0)+.035,w.z)); vec3 a=textureLod(uCielF,cielUV(h),0.).rgb; return c*T+a*(1.-T); }
float ggx(vec3 n,vec3 v,vec3 l,float r,float f0){ vec3 h=normalize(v+l); float a=r*r,nl=max(dot(n,l),0.),nv=max(dot(n,v),1e-3),nh=max(dot(n,h),0.),d=nh*nh*(a*a-1.)+1.; float D=a*a/(3.14159*d*d),k=a*.5,G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.),F=f0+(1.-f0)*pow(1.-max(dot(v,h),0.),5.); return D*G*F*nl; }
`;
