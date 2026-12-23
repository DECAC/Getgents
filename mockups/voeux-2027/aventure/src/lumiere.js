/* Les lumières visibles : faisceaux dans la brume et aurores. */
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { BRUIT3 } from "./matieres.js";
/* Un faisceau part de l'origine vers +Y ; ses bords s'évanouissent, la poussière y danse. */
export function faisceau(long, r0, r1, coul, force = 1) {
  const g = new THREE.CylinderGeometry(r1, r0, long, 48, 1, true); g.translate(0, long / 2, 0); const u = { c: { value: new THREE.Color(coul) }, k: { value: force }, t: { value: 0 }, L: { value: long } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: "varying vec3 n,e,w; varying float h; uniform float L; void main(){ h=position.y/L; vec4 p=modelViewMatrix*vec4(position,1.); e=p.xyz; n=normalMatrix*normal; w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*p; }",
    fragmentShader: `varying vec3 n,e,w; varying float h; uniform vec3 c; uniform float k,t; ${BRUIT3} void main(){ float f=abs(dot(normalize(n),normalize(e))); f=pow(f,2.6)*pow(1.-h,1.5)*smoothstep(0.,.03,h)*smoothstep(.5,6.,-e.z); f*=.55+.9*vb(w*.16+vec3(0.,-t*.25,t*.1))*vb(w*.5+vec3(t*.2,0.,0.)); gl_FragColor=vec4(c*f*k*.5,1.); }` })); m.frustumCulled = false; m.userData.u = u; return m;
}
/* Rideaux d'aurore : on traverse des couches de plus en plus hautes, du vert au violet. */
export const AURORE = `float rideau(vec2 p,float t){ float w=vb(vec3(p*.50+vec2(t*.020,0.),t*.03)),w2=vb(vec3(p*1.9+w*2.+7.,t*.06)); float x=sin(p.x*1.1+p.y*1.9+w*6.5+w2*1.1+2.2); return exp(-x*x*20.)*smoothstep(.22,.62,vb(vec3(p*.33+20.,t*.02)))*(.45+.75*vb(vec3((p+w)*vec2(9.,4.),t*.3))); }
vec3 aurore(vec3 d,float t){ if(d.y<.03) return vec3(0.); vec3 c=vec3(0.); for(int i=0;i<PAS_A;i++){ float f=(float(i)+.5)/float(PAS_A); vec2 p=d.xz/(d.y*(1.-f*.42)+.16)*1.25; float a=rideau(p,t); c+=a*mix(mix(vec3(.05,1.,.42),vec3(.06,.75,.80),smoothstep(.1,.4,f)),vec3(.62,.16,1.),smoothstep(.35,.95,f))*exp(-f*2.2); } return c*(4.4/float(PAS_A))*smoothstep(.03,.20,d.y)*smoothstep(1.1,.55,d.y); }`;
/* L'aurore est peinte dans une petite toile panoramique, avec beaucoup de couches : aucun grain, et bien moins de calcul. */
export function voute(leger, force = 0.5) {
  const u = { t: { value: 0 }, k: { value: force } }, toile = new THREE.WebGLRenderTarget(leger ? 1024 : 2048, leger ? 160 : 288, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false });
  const peintre = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: "varying vec2 q; void main(){ q=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: `#define PAS_A ${leger ? 18 : 30}\nvarying vec2 q; uniform float t; ${BRUIT3} ${AURORE} void main(){ float a=(q.x-.5)*6.2831853,e=q.y*1.3; gl_FragColor=vec4(aurore(vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e)),t),1.); }` }));
  const o = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, uniforms: { m: { value: toile.texture }, k: u.k }, vertexShader: "varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.99995; }", fragmentShader: "varying vec3 v; uniform sampler2D m; uniform float k; void main(){ vec3 d=normalize(v); float e=asin(clamp(d.y,-1.,1.))/1.3; gl_FragColor=vec4(texture2D(m,vec2(atan(d.x,-d.z)/6.2831853+.5,e)).rgb*k*step(e,.995),1.); }" }));
  o.frustumCulled = false; o.renderOrder = -4; o.userData.u = u; o.userData.peindre = (r) => { const c = r.getRenderTarget(); r.setRenderTarget(toile); peintre.render(r); r.setRenderTarget(c); }; return o;
}
