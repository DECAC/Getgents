/* Le ciel : atmosphère physique et nuages éclairés par un soleil bas. Peint une fois, par bandes, puis relu. */
import * as THREE from "three";
import { BRUIT, ATMO, CIELUV } from "./glsl.js";
import { passe, tirer } from "./outils.js";
export const SOLEIL = new THREE.Vector3(); { const e = 8.2 * Math.PI / 180, a = -13 * Math.PI / 180; SOLEIL.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }
export function ciel(renderer, W) {
  const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, wrapS: THREE.RepeatWrapping };
  const G = new THREE.WebGLRenderTarget(W, W / 4, o), F = new THREE.WebGLRenderTarget(128, 64, o), P = new THREE.WebGLRenderTarget(64, 32, { ...o, type: THREE.FloatType });
  const peint = passe({ l: { value: SOLEIL }, flou: { value: 0 } }, BRUIT + ATMO + CIELUV + /* glsl */`
uniform vec3 l; uniform float flou;
float nuee(vec2 p,float h){ vec2 q=p*.00027; float g=fbm(q*.62+5.7,3); vec2 w=vec2(bruit(q*2.+9.),bruit(q*2.+31.))-.5; float f=fbm(q*vec2(1.,1.5)+w*.55,7); float c=smoothstep(.47,.76,g+.02)*(1.-.75*smoothstep(.93,.995,normalize(p).x*l.x/length(l.xz)+normalize(p).y*l.z/length(l.xz))*smoothstep(4e3,1.2e4,length(p))); return max(0.,(f-.5)*1.35+.5-mix(.72,.47,c)-abs(h-.35)*.26)*4.2; }
void main(){ vec3 d=cielDir(u); vec3 c=atmosphere(d,l); vec3 S=trans(epaisseur(vec3(0.,RT+3200.,0.),l))*20.; float mu=dot(d,l);
 /* cirrus */ if(d.y>.004){ vec2 p=d.xz/(d.y+.045)*8000.; vec2 q=TOUR*p*.00006; q+=.5*vec2(fbm(q*2.,4),fbm(q*2.+7.,4)); float f=fbm(q*vec2(1.1,5.2)+2.,7); float a=smoothstep(.47,.80,f)*.6*smoothstep(.004,.12,d.y); vec3 k=S*(.028+.16*pow(max(mu,0.),10.)); c=mix(c,k+c*.6,a); }
 /* nappes de nuages, traversées pas à pas */ if(d.y>.006){ float T=1.; vec3 L=vec3(0.); float z0=1500.,ep=620.; float k=1./(d.y+.02); vec3 amb=atmosphere(normalize(vec3(d.x,.55,d.z)),l)*.95; float ph=.10+.75*pow(max(mu*.5+.5,0.),42.)+.13*pow(max(mu*.5+.5,0.),7.); const int N=18; float j=.5; for(int i=0;i<N;i++){ float h=(float(i)+j)/float(N); vec2 p=d.xz*k*(z0+h*ep); float n=nuee(p,h); if(n>.002){ float s=0.; for(int m=1;m<4;m++){ float r=float(m)*float(m)*95.; s+=nuee(p+l.xz*r,h+l.y*r/ep)*float(m); } float a=1.-exp(-n*1.6); vec3 lu=S*ph*(exp(-s*1.05)+.22*exp(-s*.25))+amb*vec3(1.05,1.,1.05)*(.95+.8*h); L+=T*a*lu; T*=1.-a; if(T<.01) break; } } float v=smoothstep(.012,.085,d.y); c=mix(c,c*T+L,v); }
 sortie=vec4(min(c,vec3(60.)),1.); }`);
  renderer.autoClear = false; const N = 8; G.scissorTest = true; for (let i = 0; i < N; i++) { G.scissor.set(i * W / N, 0, W / N, W / 4); tirer(renderer, peint, G); }
  /* Ciel flouté : la couleur de l'air au loin, et la lumière qui vient de partout. */
  const flou = passe({ s: { value: G.texture } }, CIELUV + /* glsl */`uniform sampler2D s; void main(){ vec3 d=cielDir(u),a=normalize(cross(d,vec3(0.,1.,.001))),b=cross(d,a); vec3 c=vec3(0.); float w=0.; for(int i=0;i<96;i++){ float r=sqrt((float(i)+.5)/96.)*.24,t=float(i)*2.39996; vec3 q=normalize(d+a*cos(t)*r+b*sin(t)*r); q.y=abs(q.y)+.002; float k=exp(-r*r*22.); c+=min(textureLod(s,cielUV(q),0.).rgb,vec3(12.))*k; w+=k; } sortie=vec4(c/w,1.); }`);
  tirer(renderer, flou, F); flou.uniforms.s.value = F.texture; tirer(renderer, flou, P);
  /* Harmoniques sphériques de la voûte, avec la neige qui renvoie la lumière par en dessous. */
  const px = new Float32Array(64 * 32 * 4); renderer.readRenderTargetPixels(P, 0, 0, 64, 32, px);
  const sh = Array.from({ length: 9 }, () => new THREE.Vector3()), B = (x, y, z) => [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)], A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25]; const haut = new THREE.Vector3();
  const aj = (x, y, z, r, g, b, w) => B(x, y, z).forEach((k, i) => { sh[i].x += r * k * w * A[i]; sh[i].y += g * k * w * A[i]; sh[i].z += b * k * w * A[i]; });
  for (let j = 0; j < 32; j++) for (let i = 0; i < 64; i++) { const v = (j + .5) / 32, e = v * v * Math.PI / 2, a = ((i + .5) / 64 - .5) * 2 * Math.PI, de = 2 * v / 32 * Math.PI / 2, w = de * Math.cos(e) * 2 * Math.PI / 64, k = (j * 64 + i) * 4; aj(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e), px[k], px[k + 1], px[k + 2], w); haut.x += px[k] * Math.sin(e) * w / Math.PI; haut.y += px[k + 1] * Math.sin(e) * w / Math.PI; haut.z += px[k + 2] * Math.sin(e) * w / Math.PI; }
  const solC = new THREE.Vector3(); { const T = [], R = 6371e3; let ex = 0, ey = 0, eo = 0; const L = 700e3 / 400; for (let i = 0; i < 400; i++) { const t = L * (i + .5), x = Math.cos(Math.asin(SOLEIL.y)) * t, y = R + 900 + SOLEIL.y * t, h = Math.hypot(x, y) - R; if (h > 6e4) break; ex += Math.exp(-h / 8000) * L; ey += Math.exp(-h / 1200) * L; eo += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * L; } const f = (r, o) => 20 * Math.exp(-(r * ex + 9e-6 * 1.1 * ey + o * eo)); solC.set(f(5.8e-6, .65e-6), f(13.5e-6, 1.881e-6), f(33.1e-6, .085e-6)); }
  const sol = haut.clone().addScaledVector(solC, SOLEIL.y / Math.PI).multiplyScalar(.8); for (let j = 0; j < 12; j++) for (let i = 0; i < 24; i++) { const e = -(j + .5) / 12 * Math.PI / 2, a = i / 24 * 2 * Math.PI, w = Math.PI / 24 * Math.cos(e) * 2 * Math.PI / 24; aj(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e), sol.x, sol.y, sol.z, w); }
  solC.set(solC.x, solC.y * 1.24, solC.z * 1.95); const K = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274]; sh.forEach((v, i) => { v.multiplyScalar(K[i]); v.x *= .78; v.y *= 1.04; v.z *= 1.62; });
  return { grand: G, flou: F, sh, solC };
}
