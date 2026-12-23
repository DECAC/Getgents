/* Le relief : une seule fonction de hauteur, érodée, cuite dans deux cartes (4 km fins, 48 km larges), où la piste est ensuite taillée. */
import * as THREE from "three";
import { BRUIT, LUMIERE } from "./glsl.js";
import { passe, tirer, lisse } from "./outils.js";
import { SOLEIL } from "./ciel.js";
export const LAC = -470;
/* La piste : son axe en fonction de z, et sa hauteur. */
export const axe = (z) => 13 * Math.sin(z * .0147 + .5) + 7 * Math.sin(z * .031 + 2.) + 24 * Math.sin(z * .0049 + 1.2) - 27.5;
export const pente = (z) => (axe(z + .5) - axe(z - .5));
const N = 2048, PRE = { x: -2048, z: -3350, t: 4096 }, LOIN = { x: -24000, z: -40000, t: 48000 };
const HAUT = BRUIT + /* glsl */`
float erode(vec2 p,int n){ float a=0.,b=.5,t=0.; vec2 d=vec2(0.); for(int i=0;i<n;i++){ vec3 v=bruitd(p); float r=1.-abs(2.*v.x-1.); d+=v.yz*(i<2?.75:.8); float k=i<6?mix(v.x,r*r,.80):v.x; a+=b*k/(1.+dot(d,d)*.26); t+=b; b*=.49; p=TOUR*p*2.02+11.7; } return a/t; }
float hauteur(vec2 p,int n){ float x=p.x,z=-p.y; float s=z>0.?-455.*(1.-exp(-z/1650.)):-z*.27*exp(z/3000.)+0.; 
 float dr=max(x,0.),ga=max(-x,0.); s+=dr*.20+max(dr-60.,0.)*.26*smoothstep(4500.,900.,abs(z+400.)); s-=300.*(1.-exp(-ga/900.))*smoothstep(3000.,300.,z)*.62;
 float am=26.+620.*smoothstep(120.,1500.,dr)*smoothstep(3800.,1200.,z)+60.*smoothstep(80.,900.,ga);
 float fond=smoothstep(3600.,9000.,z)+.95*smoothstep(3200.,8200.,ga)+.85*smoothstep(1800.,7000.,dr)*smoothstep(1200.,5000.,z)+.6*smoothstep(-200.,-4000.,z); fond=min(fond,1.25);
 vec2 l=vec2(-.231,.973); float cot=abs(x*l.y+z*l.x*-1.*-1.)/1.; float dx=(x+.231*z)/2300.+(bruit(p/1500.+3.)-.5)*1.1+(bruit(p/520.)-.5)*.45; float col=1.-.66*exp(-pow(abs(dx),1.5))*(.85+.3*bruit(p/900.+8.))*smoothstep(3000.,7000.,z);
 float e=erode(p*vec2(1.)/2300.+vec2(4.3,1.7),n); float g=erode(p/6100.+vec2(1.2,8.4),n); float h=s+(e-.33)*am*1.5+fond*col*(g*2.0-.16)*2050.; return h; }
`;
export function relief(renderer) {
  const o = { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }, R = new THREE.WebGLRenderTarget(N, N, o);
  const cuire = passe({ b: { value: new THREE.Vector3() }, n: { value: 12 } }, HAUT + "uniform vec3 b; uniform int n; void main(){ vec2 p=b.xy+u*b.z; sortie=vec4(hauteur(p,n),0.,0.,1.); }"); const px = new Float32Array(N * N * 4), carte = (B, n) => { cuire.uniforms.b.value.set(B.x, B.z, B.t); cuire.uniforms.n.value = n; tirer(renderer, cuire, R); renderer.readRenderTargetPixels(R, 0, 0, N, N, px); const H = new Float32Array(N * N); for (let i = 0; i < H.length; i++) { const h = px[i * 4], k = h - LAC; H[i] = LAC + (k > 40 ? k : k < -40 ? 0 : (k + 40) * (k + 40) / 160); } return H; };
  const HL = carte(LOIN, 13), HP = carte(PRE, 12), pas = PRE.t / N;
  const brut = (x, z) => { const a = (x - PRE.x) / pas - .5, b = (z - PRE.z) / pas - .5, i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, q = (m, n) => HP[Math.min(N - 1, Math.max(0, n)) * N + Math.min(N - 1, Math.max(0, m))]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; };
  /* Profil de la piste : le terrain lissé, qui descend toujours, avec quelques ruptures de pente. */
  const Z0 = 240, Z1 = -1700, P = new Float32Array(Z0 - Z1 + 1); { const b = P.map((_, i) => brut(axe(Z0 - i), Z0 - i)); for (let i = 0; i < P.length; i++) { let s = 0, w = 0; for (let k = -90; k <= 90; k += 3) { const j = Math.min(P.length - 1, Math.max(0, i + k)), g = Math.exp(-k * k / 3200); s += b[j] * g; w += g; } P[i] = s / w + 1.1 * Math.sin((Z0 - i) * .052) * lisse(20, -60, Z0 - i) + .5 * Math.sin((Z0 - i) * .11 + 1); } for (let i = 1; i < P.length; i++) P[i] = Math.min(P[i], P[i - 1] - .05); }
  const profil = (z) => { const a = Math.min(P.length - 1.001, Math.max(0, Z0 - z)), i = Math.floor(a), f = a - i; return P[i] * (1 - f) + P[i + 1] * f; };
  const courbe = (z) => axe(z + 6) - 2 * axe(z) + axe(z - 6);
  for (let j = 0; j < N; j++) { const z = PRE.z + (j + .5) * pas; if (z > Z0 || z < Z1) continue; const ax = axe(z), k = 1 / Math.hypot(1, pente(z)), p = profil(z), de = Math.max(-.13, Math.min(.13, courbe(z) * -.55)), bout = lisse(Z1, Z1 + 200, z); for (let i = Math.max(0, Math.floor((ax - 90 - PRE.x) / pas)); i < Math.min(N, (ax + 90 - PRE.x) / pas); i++) { const l = (PRE.x + (i + .5) * pas - ax) * k, d = Math.abs(l), w = (1 - lisse(6.5, 46, d)) * bout; if (w <= 0) continue; const c = j * N + i; const talus = .75 * Math.exp(-((d - 8.5) ** 2) / 5) + .10 * Math.max(0, d - 9); HP[c] = HP[c] * (1 - w) + (p + l * de * lisse(16, 6, d) + talus) * w; } }
  const tex = (H) => { const t = new THREE.DataTexture(H, N, N, THREE.RedFormat, THREE.FloatType); t.internalFormat = "R32F"; t.needsUpdate = true; return t; }, tP = tex(HP), tL = tex(HL), bP = new THREE.Vector4(PRE.x, PRE.z, PRE.t, PRE.t), bL = new THREE.Vector4(LOIN.x, LOIN.z, LOIN.t, LOIN.t);
  /* Cuisson de la lumière du relief : normale, ombre portée des montagnes, creux. */
  const LIRE = /* glsl */`uniform sampler2D hP,hL; uniform vec4 bP,bL; float ech(sampler2D s,vec2 a){ a=a*2048.-.5; ivec2 i=ivec2(floor(a)); vec2 f=fract(a); ivec2 m=ivec2(2047),z=ivec2(0); float p=texelFetch(s,clamp(i,z,m),0).r,q=texelFetch(s,clamp(i+ivec2(1,0),z,m),0).r,r=texelFetch(s,clamp(i+ivec2(0,1),z,m),0).r,t=texelFetch(s,clamp(i+ivec2(1,1),z,m),0).r; return mix(mix(p,q,f.x),mix(r,t,f.x),f.y); } float H(vec2 p){ vec2 a=(p-bP.xy)/bP.zw,b=(p-bL.xy)/bL.zw; vec2 e=abs(a-.5); float k=smoothstep(.48,.44,max(e.x,e.y)); float l=ech(hL,b); return k>0.?mix(l,ech(hP,a),k):l; }`;
  const uH = { hP: { value: tP }, hL: { value: tL }, bP: { value: bP }, bL: { value: bL } }, lum = passe({ ...uH, b: { value: new THREE.Vector3() }, e: { value: 2 }, l: { value: SOLEIL } }, LIRE + /* glsl */`uniform vec3 b,l; uniform float e; void main(){ vec2 p=b.xy+u*b.z; float h=H(p); vec3 n=normalize(vec3(H(p-vec2(e,0.))-H(p+vec2(e,0.)),2.*e,H(p-vec2(0.,e))-H(p+vec2(0.,e)))); vec2 s=normalize(l.xz); float ta=l.y/length(l.xz),o=1.; float t=e*2.; for(int i=0;i<90;i++){ float d=(H(p+s*t)-h-e*.3)/t; o=min(o,1.-smoothstep(ta-.012-2./t*.02,ta+.012,d)); t*=1.085; t+=e*.6; if(t>22000.||o<.01) break; } float oc=0.; for(int k=0;k<8;k++){ float a=float(k)*.7853+.2; vec2 d=vec2(cos(a),sin(a)); float m=0.; for(int j=1;j<5;j++){ float r=e*float(j*j)*1.6; m=max(m,(H(p+d*r)-h)/r-.03); } oc+=m/sqrt(1.+m*m); } sortie=vec4(n.x,n.z,o,clamp(1.-oc/8.*1.2,0.,1.)); }`);
  const cible = () => new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 8 }), cP = cible(), cL = cible();
  const po = (B, c, e) => { lum.uniforms.b.value.set(B.x, B.z, B.t); lum.uniforms.e.value = e; tirer(renderer, lum, c); }; po(PRE, cP, 2); po(LOIN, cL, 23); R.dispose();
  const hauteur = (x, z) => { const a = (x - PRE.x) / pas - .5, b = (z - PRE.z) / pas - .5, i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j; const w = (t) => { const s = 1 - t; return [s * s * s / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * s * s * s - 6 * s * s + 4) / 6, t * t * t / 6]; }, wx = w(f), wy = w(g); let s = 0; for (let n = 0; n < 4; n++) for (let m = 0; m < 4; m++) s += wx[m] * wy[n] * HP[Math.min(N - 1, Math.max(0, j - 1 + n)) * N + Math.min(N - 1, Math.max(0, i - 1 + m))]; return s; };
  const ax = new Float32Array(2048); for (let i = 0; i < 2048; i++) ax[i] = axe(Z0 - i); const tA = new THREE.DataTexture(ax, 2048, 1, THREE.RedFormat, THREE.FloatType); tA.internalFormat = "R32F"; tA.needsUpdate = true;
  return { uH, tA, Z0, cP, cL, bP, bL, hauteur, pas };
}
/* Relevés fins de la neige : une tuile de bosses, de rides de vent et de grains, dont on lit la pente. */
export function tuileNeige(renderer, T) {
  const a = new THREE.WebGLRenderTarget(T, T, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), b = new THREE.WebGLRenderTarget(T, T, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8 });
  const PER = /* glsl */`float bp(vec2 x,int q){ ivec2 p=ivec2(floor(x)); vec2 w=fract(x),k=w*w*w*(w*(w*6.-15.)+10.); ivec2 a=(p%q+q)%q,c=((p+1)%q+q)%q; return mix(mix(h2(a),h2(ivec2(c.x,a.y)),k.x),mix(h2(ivec2(a.x,c.y)),h2(c),k.x),k.y); } float fp(vec2 u,int q,int n,float g){ float a=0.,b=1.,t=0.; for(int i=0;i<n;i++){ a+=b*bp(u*float(q)+float(i)*vec2(3.,7.),q); t+=b; b*=g; q*=2; } return a/t; }`;
  /* r : bosses douces ; g : rides de vent ; b : neige remuée, mottes ; a : grain */
  tirer(renderer, passe({}, BRUIT + PER + /* glsl */`void main(){ float r=fp(u,4,6,.45); vec2 w=u+vec2(fp(u,3,4,.5),fp(u+.3,3,4,.5))*.10; float g=fp(vec2(w.x,w.y),5,2,.5); float v=0.; { float s=(w.y*34.+g*5.+bp(w*9.,9)*1.2); s=fract(s); } float ri=1.-abs(2.*bp(vec2(w.x*12.,w.y*48.),48)-1.); ri=ri*.6+.4*(1.-abs(2.*bp(vec2(w.x*24.,w.y*96.)+5.,96)-1.)); g=ri*smoothstep(.35,.65,g); float m=0.; { vec2 q=u*26.; ivec2 p=ivec2(floor(q)); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 c=((p+ivec2(i,j))%26+26)%26; vec2 o=vec2(h2(c),h2(c+91)); float R=.16+.42*pow(h2(c+47),2.5); vec2 e=vec2(p)+vec2(float(i),float(j))+o-q; float d=length(e)+.10*(bp(u*104.,104)-.5); m=max(m,sqrt(max(0.,1.-d*d/(R*R)))*R); } } m=m*1.3+.35*fp(u,20,4,.6); sortie=vec4(r,g,m,fp(u,64,3,.75)); }`), a);
  /* pente de chaque relief : (bosses, rides, mottes, grain) → dans deux textures de deux paires */
  const c = b.clone(), pt = (o) => passe({ s: { value: a.texture } }, `uniform sampler2D s; void main(){ ivec2 p=ivec2(gl_FragCoord.xy),n=textureSize(s,0); vec4 x=texelFetch(s,(p+ivec2(1,0))%n,0)-texelFetch(s,(p+ivec2(n.x-1,0))%n,0),y=texelFetch(s,(p+ivec2(0,1))%n,0)-texelFetch(s,(p+ivec2(0,n.y-1))%n,0); float k=float(n.x)*.5; sortie=vec4(x.${o}x*k,y.${o}x*k,x.${o}y*k,y.${o}y*k); }`.replace(/\.(r|b)x/g, ".$1").replace(/\.ry/g, ".g").replace(/\.by/g, ".a"));
  tirer(renderer, pt("r"), b); tirer(renderer, pt("b"), c); return [b, c];
}
/* Le sol visible : anneaux emboîtés, fins sous la luge, larges à l'horizon. */
export function sol(R, U, NG, leger) {
  const g = leger ? 48 : 80, niv = leger ? 11 : 12, base = leger ? .22 : .13, pos = [], idx = []; 
  for (let k = 0; k < niv; k++) { const d = pos.length / 3; for (let j = 0; j <= g; j++) for (let i = 0; i <= g; i++) pos.push(i - g / 2, k, j - g / 2); for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { if (k && i > g / 4 && i < g * 3 / 4 - 1 && j > g / 4 && j < g * 3 / 4 - 1) continue; const a = d + j * (g + 1) + i; idx.push(a, a + g + 1, a + 1, a + 1, a + g + 1, a + g + 2); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { NOMBRE: leger ? 7 : 12, ...(leger ? { LEGER: 1 } : {}) }, uniforms: { ...U, ...R.uH, uAxe: { value: R.tA }, uCentre: { value: new THREE.Vector2() }, uN1: { value: NG[0].texture }, uN2: { value: NG[1].texture }, uTraces: { value: null }, uTrB: { value: new THREE.Vector4(0, 0, 1, 1) } }, vertexShader: /* glsl */`precision highp float; precision highp sampler2D;
uniform sampler2D hP,hL; uniform vec4 bP,bL; uniform vec2 uCentre; out vec3 P;
float cub(sampler2D s,vec2 a){ a=a*2048.-.5; ivec2 i=ivec2(floor(a)); vec2 f=fract(a),g=1.-f; vec2 w[4]; w[0]=g*g*g/6.; w[1]=(3.*f*f*f-6.*f*f+4.)/6.; w[2]=(3.*g*g*g-6.*g*g+4.)/6.; w[3]=f*f*f/6.; float h=0.; for(int n=0;n<4;n++)for(int m=0;m<4;m++) h+=texelFetch(s,clamp(i+ivec2(m-1,n-1),ivec2(0),ivec2(2047)),0).r*w[m].x*w[n].y; return h; }
float H(vec2 p){ vec2 a=(p-bP.xy)/bP.zw,b=(p-bL.xy)/bL.zw; vec2 e=abs(a-.5); float k=smoothstep(.48,.44,max(e.x,e.y)); return k<=0.?cub(hL,b):k>=1.?cub(hP,a):mix(cub(hL,b),cub(hP,a),k); }
void main(){ float c=${base.toFixed(3)}*exp2(position.y),G=${(g / 2).toFixed(1)}; vec2 o=floor(uCentre/(2.*c)+.5)*2.*c; vec2 q=position.xz; vec2 p=o+q*c; vec2 e=abs(p-uCentre)/c; float a=smoothstep(G*.72,G-2.5,max(e.x,e.y)); vec2 f=fract(q*.5)*2.; p-=f*c*a; float h=H(p); P=vec3(p.x,h,p.y); float d=length(p-uCentre); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`, fragmentShader: "precision highp float; precision highp int; precision highp sampler2D;" + BRUIT + LUMIERE + /* glsl */`
in vec3 P; layout(location=0) out highp vec4 sortie; uniform vec4 uLuge; uniform sampler2D uForet,uAxe,uN1,uN2,uTraces; uniform vec4 uTrB;
float axeZ(float z){ float a=clamp(${R.Z0.toFixed(1)}-z,0.,2046.); int i=int(a); return mix(texelFetch(uAxe,ivec2(i,0),0).r,texelFetch(uAxe,ivec2(i+1,0),0).r,fract(a)); }
/* Sillons de patins et de skis laissés avant nous : hauteur selon l'écart à l'axe. */
float sillon(float x,float c,float l){ float d=(x-c)/l; return -exp(-d*d*d*d)+.42*exp(-pow((abs(d)-1.45)*2.6,2.)); }
float traces(vec2 p){ float x=p.x-axeZ(p.y),z=p.y,h=0.; for(int i=0;i<6;i++){ float k=float(i),c=(h2(ivec2(i,3))-.5)*9.+1.5*sin(z*(.021+.007*k)+k*2.1)+.5*sin(z*.083+k),e=.21+.08*h2(ivec2(i,9)),f=smoothstep(.25,.5,bruit(vec2(z*.03+k*13.,k))); float r=.05+.05*step(3.5,k); h+=(sillon(x,c-e,r)+sillon(x,c+e,r))*.020*f; } return h; }
float eclat(vec2 p,float t,vec3 n,vec3 v,float d){ float e=0.; for(int j=0;j<2;j++){ float s=t*(j==0?1.:2.3); vec2 q=p/s+float(j)*17.; ivec2 i=ivec2(floor(q)); vec2 f=fract(q)-.5; float a=h2(i),b=h2(i+ivec2(57,13)); vec2 o=(vec2(h2(i+7),h2(i+29))-.5)*.6; vec3 m=normalize(n+vec3(a-.5,.0,b-.5)*1.7); float r=max(dot(reflect(-v,m),uSol),0.); float w=smoothstep(.36,.05,length(f-o)); e+=w*pow(r,420.)*step(.35,h2(i+101)); } return e; }
void main(){ vec3 V=uCam-P; float d=length(V); V/=d; vec4 c=cuit(P.xz); vec3 n0=normalize(vec3(c.x,sqrt(max(1.-c.x*c.x-c.y*c.y,.02)),c.y)); float raide=n0.y;
 float x=P.x-axeZ(P.z),piste=smoothstep(7.6,5.2,abs(x))*smoothstep(-1650.,-1500.,P.z); vec2 p=P.xz;
 /* pente fine */
 vec4 a1=texture(uN1,p/23.),a2=texture(uN1,TOUR*p/6.1+.37),b1=texture(uN2,p/2.9),b2=texture(uN2,TOUR*p/.83+.2); float fr=smoothstep(.3,.7,bruit(p*.045+4.));
 vec2 g=a1.xy*.060+a2.xy*.040*TOUR*1.; g+=a1.zw*mix(.011,.002,piste)*fr+(a2.zw*TOUR)*mix(.0035,.001,piste); g+=b1.xy*mix(.0015,.010,piste*fr*fr)+(b2.xy*TOUR)*mix(.0012,.0045,piste)+(b2.zw*TOUR)*.0036+b1.zw*.0022;
 float tr=0.; if(piste>.01&&d<140.){ float e=.012+d*.0006; float t0=traces(p); vec2 t=vec2(traces(p+vec2(e,0.))-t0,traces(p+vec2(0.,e))-t0)/e; g+=t*piste*smoothstep(140.,50.,d); tr=t0*piste; }
 vec2 tu=(p-uTrB.xy)/uTrB.zw; float creux=0.; if(uTrB.z>1.&&all(greaterThan(tu,vec2(.01)))&&all(lessThan(tu,vec2(.99)))){ vec2 e=1./vec2(textureSize(uTraces,0)); float t0=texture(uTraces,tu).r; g+=vec2(texture(uTraces,tu+vec2(e.x,0.)).r-t0,texture(uTraces,tu+vec2(0.,e.y)).r-t0)/(e*uTrB.zw); creux=clamp(-t0*9.,0.,1.); }
 float att=1./(1.+d*.0035); vec3 n=normalize(n0-vec3(g.x,0.,g.y)*att*n0.y);
 /* rocher là où la neige ne tient pas */
 float ec=1./(1.+d*.0006); float br=mix(fbm(p*.0042,5),fbm(p*.035,4),clamp(ec*1.3-.2,0.,1.))-.5; float roc=0.; vec3 cr=vec3(0.); if(raide<.90){ float q=raide+br*.34; roc=smoothstep(.79,.70,q); if(roc>.001){ vec2 s=vec2(dot(p,vec2(.7,.7)),P.y); float st=fbm(vec2(s.x*.02,P.y*.11)+br*1.5,5),fi=fbm(s*.35,5),gr=fbm(s*2.6,3); cr=mix(vec3(.060,.053,.050),vec3(.23,.195,.165),st*.75+gr*.35-.1)*mix(.55,1.15,smoothstep(.3,.6,fi)); vec3 e=vec3(fbm(s*.35+vec2(.2,0.),4)-fbm(s*.35-vec2(.2,0.),4),0.,0.); n=normalize(mix(n,n0+vec3((fi-.5)*1.1,(gr-.5)*.8,(st-.5)*1.2),roc)); float nx=d>1500.?fbm(vec2(s.x*.012,P.y*.03)+3.,4):fbm(vec2(s.x*.12,P.y*.45)+3.,4); roc*=smoothstep(.66,.50,nx+max(n.y-.55,0.)*.5); } }
 float df=texture(uForet,(P.xz-uPreB.xy)/uPreB.zw).r*smoothstep(110.,230.,d); { vec2 e=abs((P.xz-uPreB.xy)/uPreB.zw-.5); df*=step(max(e.x,e.y),.5); } float o=ombre(P,n0,1.)*(1.-.8*df),ao=(1.-.45*df)*c.w*mix(1.,.80,creux); { vec3 q=P-uLuge.xyz; ao*=1.-uLuge.w*.62*exp(-dot(q,q)*3.2); } float nl=dot(n,uSol),nv=max(dot(n,V),0.);
 /* neige : lumière qui s'étale sous la surface, brillance rasante vers le soleil, éclats de cristaux */
 vec3 sn=vec3(.86,.895,.94)*(1.-.10*piste*(1.-fr))*(1.+tr*3.); float w=.18; float dif=max((nl+w)/((1.+w)*(1.+w)),0.); vec3 sss=vec3(1.,.93,.86)*pow(clamp(dot(-V,uSol),0.,1.),3.)*.055; vec3 E=voute(n)*ao; vec3 so=uSolC*o; 
 vec3 cn=sn*(so*(dif/3.14159+sss*(.35+.65*smoothstep(-.4,.3,nl)))+E/3.14159); float rg=mix(.50,.36,piste); cn+=so*ggx(n,V,uSol,rg,.028)*.75; vec3 rf=reflect(-V,n); rf.y=abs(rf.y); cn+=textureLod(uCielF,cielUV(rf),0.).rgb*(.02+.30*pow(1.-nv,5.))*ao*.55;
 #ifndef LEGER
 if(d<70.&&roc<.9){ float t=.006*exp2(max(0.,floor(log2(max(d,2.)/2.)))); cn+=so*eclat(p,t,n,V,d)*2.6*smoothstep(70.,25.,d); }
 #endif
 vec3 col=cn; if(roc>.001){ vec3 k=cr*(so*max(nl,0.)/3.14159+E/3.14159)+so*ggx(n,V,uSol,.6,.04)*.5; col=mix(cn,k,roc); }
 /* lac gelé */ if(P.y<${(LAC + 6).toFixed(1)}){ float g2=smoothstep(${(LAC + 6).toFixed(1)},${(LAC + .5).toFixed(1)},P.y)*smoothstep(.62,.40,fbm(p*.0021,5)); vec3 gi=textureLod(uCielF,cielUV(vec3(-V.x,abs(V.y),-V.z)),0.).rgb*(.06+.94*pow(1.-abs(V.y),5.))+vec3(.012,.022,.032)+so*ggx(normalize(vec3(g.x*.05,1.,g.y*.05)),V,uSol,.16,.03); col=mix(col,gi,g2*.85); }
 sortie=vec4(lointain(col,P),1.); }` });
  const M = new THREE.Mesh(geo, m); M.frustumCulled = false; return M;
}
