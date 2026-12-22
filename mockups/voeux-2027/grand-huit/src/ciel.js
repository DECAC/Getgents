/* Le ciel : couleurs d'étoiles réelles (température), loi des magnitudes, Voie lactée et ses nuages de poussière. Calculé une fois, dans un cube. */
import * as THREE from "three";
import { BRUIT3 } from "./matieres.js";
export function ciel(renderer, scene, leger) {
  const cible = new THREE.WebGLCubeRenderTarget(leger ? 768 : 1536, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: "varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: `precision highp float; varying vec3 v; ${BRUIT3}
    float f7(vec3 p){ float a=.5,s=0.; for(int i=0;i<8;i++){ s+=a*vb(p); p=p*2.07+vec3(3.1,1.7,5.3); a*=.52; } return s; }
    void main(){ vec3 d=normalize(v); vec3 ax=normalize(vec3(.42,.70,-.58)); float b=dot(d,ax); vec3 w=d+.35*vec3(f7(d*2.1),f7(d*2.1+9.),f7(d*2.1+21.))-.17;
      float n=f7(w*3.2+2.),m=f7(w*7.5+11.),po=f7(w*5.0+31.); float bande=exp(-b*b*9.),coeur=exp(-b*b*34.); vec3 ce=normalize(vec3(-.55,.05,-.84)); float bu=exp(-(1.-dot(d,ce))*3.2)*exp(-b*b*7.);
      vec3 c=vec3(.0035,.0060,.0165)+vec3(.006,.012,.030)*n; c+=vec3(.060,.075,.125)*bande*smoothstep(.30,.80,n)*1.5; c+=mix(vec3(.10,.16,.34),vec3(.36,.22,.20),smoothstep(.3,.7,n))*coeur*smoothstep(.34,.75,m)*.62; c+=vec3(.95,.62,.36)*bu*smoothstep(.22,.8,n)*.55;
      float pou=smoothstep(.48,.72,po)*exp(-pow(b*7.-.35*(n-.5)*4.,2.)); c*=1.-.86*pou; 
      float ne=smoothstep(.56,.86,f7(w*2.6+50.)); c+=vec3(.55,.08,.20)*ne*bande*.62; float nb=smoothstep(.58,.9,f7(w*2.2+77.)); c+=vec3(.05,.22,.50)*nb*.42; c+=vec3(.02,.20,.24)*smoothstep(.60,.9,f7(w*3.1+120.))*.22;
      c+=vec3(.9,.85,.8)*bande*pow(vb(d*420.),18.)*1.4; gl_FragColor=vec4(max(c,0.),1.); }` })));
  const cam = new THREE.CubeCamera(0.1, 50, cible); cam.update(renderer, s); scene.background = cible.texture;
  // Les étoiles visibles : des points nets, avec leur éclat et leur couleur.
  const n = leger ? 5000 : 11000, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n), ax = new THREE.Vector3(0.42, 0.70, -0.58).normalize(), d = new THREE.Vector3(); let g = 11; const al = () => (g = (g * 16807) % 2147483647) / 2147483647;
  const noir = (T) => { const t = T / 100; const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332), v = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755), b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; return [r, v, b].map((x) => Math.pow(Math.max(0, Math.min(255, x)) / 255, 2.2)); };
  for (let i = 0; i < n; i++) { do { const z = al() * 2 - 1, a = al() * 6.2832, r = Math.sqrt(1 - z * z); d.set(r * Math.cos(a), z, r * Math.sin(a)); } while (al() > 0.35 + 0.65 * Math.exp(-Math.pow(d.dot(ax) * 3.4, 2))); pos.set([d.x * 900, d.y * 900, d.z * 900], i * 3); mag[i] = Math.min(1, 0.055 * Math.pow(al() + 1e-4, -0.52)); const T = [3400, 4300, 5600, 7200, 9800, 15000][Math.floor(Math.pow(al(), 0.8) * 6)] * (0.9 + al() * 0.2); col.set(noir(T), i * 3); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("col", new THREE.BufferAttribute(col, 3)); geo.setAttribute("mag", new THREE.BufferAttribute(mag, 1));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, dpr: { value: 1 }, force: { value: 1 } },
    vertexShader: "attribute vec3 col; attribute float mag; uniform float t,dpr; varying vec3 vC; varying float vM; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w*.99999; float sc=1.+.22*sin(t*(2.+mag*3.)+position.x*.7)*smoothstep(.05,.3,mag); vM=mag; vC=col*(.35+7.*mag*mag+1.6*mag)*sc; gl_PointSize=dpr*(1.5+22.*pow(mag,1.25)); }",
    fragmentShader: "varying vec3 vC; varying float vM; uniform float force; void main(){ vec2 e=gl_PointCoord*2.-1.; float r=length(e); float k=mix(3.2,13.,smoothstep(.0,.35,vM)); float c=exp(-r*r*k*k*.28); float a=smoothstep(.22,.55,vM); c+=a*.20*(exp(-abs(e.x)*46.)*exp(-abs(e.y)*4.2)+exp(-abs(e.y)*46.)*exp(-abs(e.x)*4.2))*smoothstep(1.,.5,r); c+=a*.025*exp(-r*4.); gl_FragColor=vec4(vC*c*force,1.); }" });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = -5; const groupe = new THREE.Group(); groupe.add(pts); scene.add(groupe); return { groupe, mat };
}
