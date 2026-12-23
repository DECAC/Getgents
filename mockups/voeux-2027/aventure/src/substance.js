/* « Bonne année 2027 » en vraie matière : les lettres sont un volume que la souris pétrit, et dont un clic change la substance.
   Un champ de déplacement (calculé par la carte graphique) emporte la matière ; le volume est ensuite sculpté rayon par rayon. */
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { BRUIT3 } from "./matieres.js";
import { clamp, lerp } from "./parcours.js";

export const SUBSTANCES = [
  { nom: "Or", coul: "#ffc861", raideur: 7, frein: 2.6, prise: 1.0 },
  { nom: "Glace", coul: "#a9e2ff", raideur: 34, frein: 5.5, prise: 0.7 },
  { nom: "Encre", coul: "#3f63e0", raideur: 2.4, frein: 1.3, prise: 1.35 },
  { nom: "Braise", coul: "#ff5a1f", raideur: 9, frein: 3.4, prise: 0.9 },
  { nom: "Neige", coul: "#f4f8ff", raideur: 3.6, frein: 6.5, prise: 1.2 },
];

/* Distance signée au bord des lettres, mesurée une fois pour toutes. */
function distances(cv) {
  const w = cv.width, h = cv.height, px = cv.getContext("2d").getImageData(0, 0, w, h).data, INF = 1e12;
  const passe = (dedans) => {
    const g = new Float64Array(w * h); for (let i = 0; i < w * h; i++) g[i] = (px[i * 4 + 3] > 127) === dedans ? 0 : INF;
    const n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    const ligne = (de, pas, m) => { for (let q = 0; q < m; q++) f[q] = g[de + q * pas]; let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < m; q++) { let s; do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = INF; } k = 0; for (let q = 0; q < m; q++) { while (z[k + 1] < q) k++; g[de + q * pas] = (q - v[k]) * (q - v[k]) + f[v[k]]; } };
    for (let x = 0; x < w; x++) ligne(x, w, h); for (let y = 0; y < h; y++) ligne(y * w, 1, w); return g;
  };
  const a = passe(true), b = passe(false), o = new Float32Array(w * h); for (let i = 0; i < w * h; i++) o[i] = Math.sqrt(a[i]) - Math.sqrt(b[i]); return o;
}
function lettres(lignes, W, H, famille) {
  const w = finesse, h = Math.round(w * H / W), cv = document.createElement("canvas"); cv.width = w; cv.height = h; const c = cv.getContext("2d", { willReadFrequently: true }), k = w / W; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.lineJoin = "round"; c.fillStyle = c.strokeStyle = "#fff";
  for (const [texte, large, y] of lignes) { c.font = `100px ${famille}`; const t = 100 * large * k / c.measureText(texte).width; c.font = `${t}px ${famille}`; c.lineWidth = 0.10 * k; c.strokeText(texte, w / 2, y * k); c.fillText(texte, w / 2, y * k); }
  const d = distances(cv), o = new Uint16Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = clamp(x + i, 0, w - 1), Y = clamp(y + j, 0, h - 1); s += d[Y * w + X]; n++; } o[(h - 1 - y) * w + x] = THREE.DataUtils.toHalfFloat(s / n / k); }
  const t = new THREE.DataTexture(o, w, h, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

const CIEL = `
vec3 ciel(vec3 d,float r){ float h=d.y; float s=pow(max(dot(normalize(vec3(d.x,0.,d.z)+1e-4),vec3(-.423,0.,-.906)),0.),3.);
  vec3 c=mix(vec3(.030,.045,.17),vec3(.34,.19,.34),exp(-max(h,0.)*3.6)); c+=vec3(2.6,1.0,.42)*s*exp(-abs(h)*5.); c=mix(c,vec3(.16,.105,.10)+vec3(.5,.22,.1)*s,smoothstep(.02,-.16-r*.4,h));
  float w=sin(d.x*5.+sin(d.z*4.+T*.13)*1.6+T*.1); c+=mix(vec3(.05,.95,.55),vec3(.5,.2,1.),smoothstep(.25,.7,h))*exp(-w*w*5.)*smoothstep(.08,.3,h)*smoothstep(1.,.5,h)*.85;
  vec3 a=normalize(vec3(-.55,.62,.56)),b=normalize(vec3(.80,.22,.55)); c+=vec3(1.,.86,.66)*7.*smoothstep(.90-r*.4,.965+r*.03,dot(d,a))*(1.-r*.75); c+=vec3(.45,.65,1.)*3.4*smoothstep(.955-r*.3,.985+r*.01,dot(d,b))*(1.-r*.7);
  c+=vec3(1.,.93,.82)*3.*smoothstep(.055+r*.1,.0,abs(d.x*.92+d.y*.38-.30))*step(.0,d.z)*smoothstep(-.3,.2,d.y)*(1.-r); return c; }`;

let finesse = 1536;
export function substance(renderer, leger) {
  if (leger) finesse = 1024;
  const G = new THREE.Group(), quad = new FullScreenQuad(), sw = leger ? 160 : 256;
  const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  let A = rt(), B = rt(), W = 36, H = 18;
  const T = { value: 0 }, taille = { value: new THREE.Vector2(W, H) };
  const sim = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { e: { value: null }, L: taille, T, dt: { value: 0.016 }, a: { value: new THREE.Vector2() }, mv: { value: new THREE.Vector2() }, imp: { value: new THREE.Vector4(0, 0, 0, 2) }, k: { value: 7 }, fr: { value: 2.6 }, souf: { value: 0 }, px: { value: new THREE.Vector2() } }, vertexShader: "varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: `precision highp float; varying vec2 u; uniform sampler2D e; uniform vec2 L,a,mv,px; uniform vec4 imp; uniform float dt,k,fr,T,souf;
    void main(){ vec2 v=texture2D(e,u).zw; vec4 A=texture2D(e,u-v*dt/L); vec2 V=A.zw,D=A.xy+V*dt; vec2 m=(texture2D(e,u+vec2(px.x,0.)).zw+texture2D(e,u-vec2(px.x,0.)).zw+texture2D(e,u+vec2(0.,px.y)).zw+texture2D(e,u-vec2(0.,px.y)).zw)*.25; V=mix(V,m,.16);
      vec2 p=(u-.5)*L; V-=D*k*dt; V*=exp(-fr*dt); vec2 q=p-a; V+=mv*exp(-dot(q,q)/2.6); q=p-imp.xy; float r=length(q); V+=q/(r+.35)*imp.z*exp(-r*r/(imp.w*imp.w));
      V+=souf*dt*vec2(sin(p.y*1.7+T*2.1+sin(p.x*1.1)),1.2+sin(p.x*2.3-T*1.7)); float l=length(V); V*=min(1.,30./(l+1e-4)); l=length(D); D*=min(1.,7./(l+1e-4)); vec2 b=smoothstep(vec2(.5),vec2(.46),abs(u-.5)); gl_FragColor=vec4(D,V)*b.x*b.y; }` });
  const U = { tS: { value: null }, tD: { value: null }, L: taille, T, cam: { value: new THREE.Vector3() }, ne: { value: 0 }, de: { value: 0 }, vers: { value: 0 }, onde: { value: new THREE.Vector3(0, 0, 999) }, ecl: { value: 0 } };
  const pas = leger ? 30 : 56;
  const mat = new THREE.ShaderMaterial({ transparent: true, side: THREE.BackSide, uniforms: U, vertexShader: "varying vec3 o; void main(){ o=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `precision highp float; varying vec3 o; uniform sampler2D tS,tD; uniform vec2 L; uniform vec3 cam,onde; uniform float T,ne,de,vers,ecl; uniform mat4 projectionMatrix,modelViewMatrix; ${BRUIT3} ${CIEL}
    const float R=.66;
    float plan(vec3 p,out vec4 D){ vec2 u=p.xy/L+.5; D=texture2D(tD,u); vec2 q=p.xy-D.xy,w=q/L+.5; vec2 b=step(abs(w-.5),vec2(.5)); float s=b.x*b.y>.5?texture2D(tS,w).r:2.; float na=clamp(ne*1.5-(w.x*.45+.05),0.,1.); return s+(1.-na)*(1.4+.5*sin(q.x*3.)); }
    float map(vec3 p){ vec4 D; float s=plan(p,D)-.05-.035*sin(p.x*2.1+T*1.1+p.y)*sin(p.y*2.7-T*.9); return length(vec2(max(s+R,0.),p.z))-R; }
    float melange(vec3 p){ return smoothstep(.35,-.35,length(p.xy-onde.xy)-onde.z+(fb(vec3(p.xy*.9,3.))-.5)*2.6); }
    vec3 bosse(vec3 n,vec3 q,float f,float a){ float e=.05; float c=fb(q*f); return normalize(n-a*(vec3(fb((q+vec3(e,0.,0.))*f),fb((q+vec3(0.,e,0.))*f),fb((q+vec3(0.,0.,e))*f))-c)/e); }
    vec3 matiere(float id,vec3 p,vec3 q,vec3 n,vec3 v,float vit,float s){ float nv=clamp(dot(n,-v),0.,1.),F=pow(1.-nv,5.); vec3 sol=normalize(vec3(-.50,.42,-.62)),cle=normalize(vec3(-.55,.62,.56)); float oc=.55+.45*smoothstep(-.9,.6,n.y);
      if(id<.5){ n=normalize(n+.05*vec3(sin(q.x*5.+T*1.6),sin(q.y*6.-T*1.3),0.)*(.4+min(vit*.12,1.2))); vec3 r=reflect(v,n); vec3 f0=vec3(1.,.70,.27); vec3 c=ciel(r,.10)*mix(f0,vec3(1.),F); c+=f0*vec3(.13,.085,.05)+f0*.10*smoothstep(.0,.9,vit*.1); return c*oc; }
      if(id<1.5){ vec3 n2=bosse(n,q,1.5,.10); vec3 r=reflect(v,n2),rf=refract(v,n2,.76); float fe=.04+.96*F; float cr=fb(q*1.7+4.); float fis=smoothstep(.035,.0,abs(cr-.5))*.55+smoothstep(.02,.0,abs(fb(q*3.4+9.)-.47))*.35; vec3 dedans=ciel(rf,.25)*vec3(.26,.55,.78)*.62+vec3(.02,.13,.30)*(.5+.9*nv)+vec3(.55,.85,1.)*fis*.75; dedans+=vec3(1.,.6,.35)*pow(max(dot(rf,sol),0.),4.)*.7; float bu=step(.93,hh(floor(q*5.)))*smoothstep(.35,.1,length(fract(q*5.)-.5)); return mix(dedans+bu*.25,ciel(r,.03),fe)+pow(max(dot(r,cle),0.),180.)*4.; }
      if(id<2.5){ vec3 r=reflect(v,n),rf=refract(v,n,.8); vec3 z=q+rf*1.1; float g=fb(z*.9+vec3(T*.05,0.,0.)); vec3 c=mix(vec3(.006,.012,.07),vec3(.05,.12,.52),smoothstep(.3,.75,g)); c+=vec3(.42,.10,.45)*smoothstep(.55,.8,fb(z*1.5+20.))*.6; for(int k=0;k<2;k++){ float e=3.6+float(k)*3.; vec3 i=floor(z*e),fr=fract(z*e)-.5; float hs=hh(i+float(k)); c+=vec3(1.,.86,.62)*step(.86,hs)*smoothstep(.26,.0,length(fr))*(1.5+1.3*sin(T*3.+hs*400.))*(k==0?2.4:1.); } c+=ciel(r,.02)*(.05+.95*F)*.9; c+=vec3(1.,.62,.24)*pow(1.-nv,2.6)*.55; return c; }
      if(id<3.5){ float a=fb(q*1.3+vec3(0.,-T*.10,0.)),b=fb(q*3.6+a*2.); vec3 n2=bosse(n,q,3.2,.16); float ch=smoothstep(.56,.30,b)*(.55+.45*sin(T*1.8+a*14.)*.6)+smoothstep(.0,7.,vit)*.9; float fi=smoothstep(.055,.0,abs(b-.47)); vec3 l=mix(vec3(1.3,.085,.008),vec3(3.6,.80,.07),clamp(fi+ch*.6,0.,1.)); vec3 c=vec3(.045,.026,.022)*(.4+1.8*max(dot(n2,cle),0.))+ciel(reflect(v,n2),.6)*.06; return c+l*clamp(ch*.62+fi*1.1-.10,0.,1.6)+vec3(1.2,.25,.05)*pow(1.-nv,3.)*.5; }
      vec3 n2=bosse(n,q,4.6,.13); float di=max(dot(n2,cle),0.),ar=pow(max(dot(n2,sol)*.5+.5,0.),2.); vec3 c=vec3(.95,.97,1.)*(di*vec3(1.05,.94,.80)*.86+vec3(.16,.21,.40)*(.65+.55*n2.y)+vec3(.85,.42,.26)*ar*.55); vec3 i=floor(q*22.); float g=step(.975,hh(i))*pow(max(dot(normalize(vec3(hh(i+1.),hh(i+2.),hh(i+3.))-.5),normalize(cle-v)),0.),6.); return c*oc+g*6.; }
    void main(){ vec3 v=normalize(o-cam); vec3 b=vec3(L*.5,1.25),i1=(-b-cam)/v,i2=(b-cam)/v,mi=min(i1,i2); float t=max(max(max(mi.x,mi.y),mi.z),0.),fin=length(o-cam); float d=1.,pr=1.,tp=t; vec3 p; for(int i=0;i<${pas};i++){ p=cam+v*t; d=map(p); float c=d/(t*.0016); if(c<pr){ pr=c; tp=t; } if(d<.004*(1.+t*.02)||t>fin) break; t+=d*.72; }
      float al=1.; if(d>.03){ if(pr>=.98) discard; al=1.-pr; t=tp; p=cam+v*t; } vec2 e=vec2(.03,-.03); vec3 n=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx)); vec4 D; float s=plan(p,D); vec3 q=vec3(p.xy-D.xy,p.z); float vit=length(D.zw); float m=vers==de?0.:melange(p); vec3 c=m<.995?matiere(de,p,q,n,v,vit,s):vec3(0.); if(m>.005) c=mix(c,matiere(vers,p,q,n,v,vit,s),m); if(vers!=de) c+=vec3(3.,1.9,.9)*pow(4.*m*(1.-m),2.); c+=vec3(2.6,1.6,.7)*ecl;
      vec4 z=projectionMatrix*modelViewMatrix*vec4(p,1.); gl_FragDepth=clamp(z.z/z.w*.5+.5,0.,1.); gl_FragColor=vec4(max(c,0.),al); }` });
  const boite = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); boite.frustumCulled = false; G.add(boite);
  const inv = new THREE.Matrix4(); let actuel = 0, rayon = 999, veut = null;
  return { G, get W() { return W; }, get H() { return H; }, get actuel() { return veut === null ? actuel : veut; }, naissance: U.ne, eclat: U.ecl,
    composer(portrait, famille) { if (portrait) { W = 21; H = 25; } else { W = 37; H = 20; } taille.value.set(W, H); U.tS.value?.dispose(); U.tS.value = lettres(portrait ? [["Bonne", 15, 7.6], ["année", 14, 14], ["2027", 17, 22.4]] : [["Bonne année", 30, 7.9], ["2027", 23.5, 17.6]], W, H, famille); const sh = Math.round(sw * H / W); A.setSize(sw, sh); B.setSize(sw, sh); sim.uniforms.px.value.set(1 / sw, 1 / sh); boite.geometry.dispose(); boite.geometry = new THREE.BoxGeometry(W, H, 2.5); for (const r of [A, B]) { renderer.setRenderTarget(r); renderer.setClearColor(0, 0); renderer.clear(); } renderer.setRenderTarget(null); U.tD.value = A.texture; },
    /* p : la souris dans le plan des lettres ; v : son mouvement */
    pas(dt, t, camera, p, v) { T.value = t; G.updateMatrixWorld(); U.cam.value.copy(camera.position).applyMatrix4(inv.copy(G.matrixWorld).invert()); const S = SUBSTANCES[this.actuel], u = sim.uniforms; u.k.value = S.raideur; u.fr.value = S.frein; u.souf.value = this.actuel === 3 ? 1.5 : 0; if (p) { u.a.value.copy(p); u.mv.value.copy(v).multiplyScalar(S.prise); } else u.mv.value.set(0, 0); u.dt.value = Math.min(dt, 0.033); u.e.value = A.texture; const av = renderer.getRenderTarget(); quad.material = sim; renderer.setRenderTarget(B); quad.render(renderer); renderer.setRenderTarget(av); [A, B] = [B, A]; U.tD.value = A.texture; u.imp.value.z = 0; u.mv.value.set(0, 0); if (veut !== null) { rayon += dt * (9 + rayon * 1.1); U.onde.value.z = rayon; if (rayon > 52) { actuel = veut; veut = null; U.de.value = U.vers.value = actuel; } } U.ecl.value *= Math.exp(-dt * 3); },
    pousser(p, force, large = 2.2) { sim.uniforms.imp.value.set(p.x, p.y, force, large); },
    changer(i, p) { if (veut !== null) { actuel = veut; U.de.value = actuel; } if (i === actuel) { veut = null; U.vers.value = actuel; return; } veut = i; rayon = 0; U.vers.value = i; U.onde.value.set(p ? p.x : 0, p ? p.y : 0, 0); },
    fixer(i) { actuel = i; veut = null; U.de.value = U.vers.value = i; } };
}

/* La signature : l'encre d'or avance, et l'on sait où se trouve la pointe de la plume. */
export function signature(texte, famille, large = 17) {
  const w = 1536, h = 400, cv = document.createElement("canvas"); cv.width = w; cv.height = h; const c = cv.getContext("2d", { willReadFrequently: true }); c.textAlign = "center"; c.textBaseline = "alphabetic"; c.fillStyle = c.strokeStyle = "#fff"; c.font = `100px ${famille}`; const t = Math.min(230, 100 * w * 0.86 / c.measureText(texte).width); c.font = `${t}px ${famille}`; c.lineWidth = 3; c.strokeText(texte, w / 2, h * 0.66); c.fillText(texte, w / 2, h * 0.66);
  const px = c.getImageData(0, 0, w, h).data, N = 192, ys = []; let dernier = 0.5, x0 = 1, x1 = 0; for (let i = 0; i < N; i++) { let s = 0, m = 0; for (let x = Math.floor(i * w / N); x < (i + 1) * w / N; x += 2) for (let y = 0; y < h; y += 2) { const a = px[(y * w + x) * 4 + 3]; s += a; m += a * y; } if (s > 900) { dernier = m / s / h; x0 = Math.min(x0, i / N); x1 = Math.max(x1, (i + 1) / N); } ys.push(dernier); } for (let k = 0; k < 2; k++) for (let i = 1; i < N - 1; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 16; const u = { m: { value: tex }, x: { value: 0 }, t: { value: 0 } }, H = large * h / w;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(large, H), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 v; uniform sampler2D m; uniform float x,t; void main(){ float a=texture2D(m,v).a,f=smoothstep(x+.004,x-.004,v.x); float c=exp(-max(x-v.x,0.)*14.); float o=texture2D(m,v+vec2(-.0016,.007)).a; float re=pow(.5+.5*sin(v.x*22.-t*1.4+v.y*5.),8.); vec3 or=mix(vec3(1.,.60,.17),vec3(1.,.86,.52),a-o*.4+re*.6)*(1.35+re*.9); float omb=0.; for(int k=0;k<10;k++){ float g=float(k)*.628; omb+=texture2D(m,v+vec2(cos(g)*.006,sin(g)*.022+.010)).a; } omb=min(omb*.13,.8); vec3 col=mix(vec3(.05,.02,.08),or+vec3(3.,1.4,.4)*c*step(x,.985),a); gl_FragColor=vec4(col/max(max(a,omb),.001)*max(a,omb),max(a,omb)*f); }" })); o.frustumCulled = false;
  { const z = new THREE.Mesh(o.geometry, new THREE.ShaderMaterial({ colorWrite: false, uniforms: u, vertexShader: o.material.vertexShader, fragmentShader: "varying vec2 v; uniform sampler2D m; uniform float x; void main(){ if(texture2D(m,v).a<.3||v.x>x) discard; gl_FragColor=vec4(1.); }", transparent: true })); z.renderOrder = 9; z.frustumCulled = false; o.add(z); } // sa profondeur : la mise au point la garde nette
  return { o, u, ecrire(k) { const x = lerp(x0, x1, k); u.x.value = k >= 1 ? 1.1 : x; const i = clamp(x * N, 0, N - 1.01), j = Math.floor(i), y = lerp(ys[j], ys[j + 1], i - j); return new THREE.Vector3((x - 0.5) * large, (0.5 - y) * H, 0.15); } };
}

/* Les feux d'artifice : chaque gerbe est une pluie d'étincelles calculée par la carte graphique. */
export function artifices(leger) {
  const G = new THREE.Group(), n = leger ? 130 : 220, q = 4, d = new Float32Array(n * q * 3), l = new Float32Array(n * q * 2); for (let i = 0; i < n; i++) { const z = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - z * z), f = 0.82 + Math.random() * 0.18, s = Math.random(); for (let k = 0; k < q; k++) { d.set([r * Math.cos(a) * f, z * f, r * Math.sin(a) * f], (i * q + k) * 3); l.set([k, s], (i * q + k) * 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(d, 3)); g.setAttribute("l", new THREE.BufferAttribute(l, 2)); const haut = { value: 800 }, B = [];
  for (let i = 0; i < 9; i++) { const u = { a: { value: 9 }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, R: { value: 9 }, haut }, m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: "attribute vec2 l; uniform float a,R,haut; varying float v,s; void main(){ float t=max(a-l.x*.045,0.); vec3 p=position*R*(1.-exp(-2.6*t))-vec3(0.,1.35*t*t,0.); vec4 e=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*e; s=l.y; v=exp(-t*1.15)*smoothstep(3.2,1.6,a)*(1.-l.x*.23)*step(l.x*.045,a)*(.7+.6*sin(a*28.+l.y*60.)*smoothstep(1.,2.,a)); gl_PointSize=clamp(haut*.30*(.55+.5*l.y)*(1.-l.x*.16)/-e.z,1.,22.); }", fragmentShader: "uniform vec3 c1,c2; varying float v,s; void main(){ float r=length(gl_PointCoord*2.-1.); gl_FragColor=vec4(mix(c1,c2,s)*exp(-r*r*4.5)*max(v,0.)*4.,1.); }" })); m.frustumCulled = false; m.visible = false; G.add(m); B.push({ m, u }); }
  const PAL = [["#ffc861", "#fff2cc"], ["#ff4b3a", "#ffb27a"], ["#58b6ff", "#d9f0ff"], ["#46e3a0", "#e6ffd8"], ["#b57bff", "#ffd0f0"]]; let k = 0;
  return { G, haut, tirer(p, R = 9) { const b = B[k++ % B.length], c = PAL[Math.floor(Math.random() * PAL.length)]; b.m.position.copy(p); b.u.a.value = 0; b.u.R.value = R; b.u.c1.value.set(c[0]); b.u.c2.value.set(c[1]); b.m.visible = true; }, pas(dt) { for (const b of B) if (b.m.visible) { b.u.a.value += dt; if (b.u.a.value > 3.2) b.m.visible = false; } } };
}
