/*
 * Vœux 2027 — essai 3D du temps 3, « Quitter 2026 ».
 * Un monde en papier plié (three.js) : neige, sapins origami, tour au loin,
 * la page de décembre 2026 qui ondule au vent puis s'envole vers la tour.
 * Tout mouvement est calculé (ondes, particules recyclées) : la boucle est
 * infinie par construction. Le son (moteur A) suit le vent.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const lisse = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const easeIO = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const tactile = matchMedia("(pointer: coarse)").matches;
const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
const leger = tactile || Math.min(innerWidth, innerHeight) < 700;
let graine = 7;
const ANIMES = [];
const VISEE = new THREE.Vector3(0.45, 2.75, 0.1);
const alea = () => { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; };

/* ═════════ Rendu ═════════ */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, leger ? 1.25 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
$("#scene").prepend(renderer.domElement);

const scene = new THREE.Scene();
const BRUME = new THREE.Color("#1a2c55");
scene.fog = new THREE.FogExp2(BRUME, 0.012);
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 900);

/* Grain du papier : une texture de bruit, pour le relief de toutes les surfaces. */
function texturePapier(n = 256) {
  const cv = document.createElement("canvas"); cv.width = cv.height = n; const c = cv.getContext("2d"); const img = c.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = 128 + (Math.random() - 0.5) * 70 + (Math.random() < 0.02 ? -50 : 0); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  c.putImageData(img, 0, 0); c.globalAlpha = 0.25; for (let k = 0; k < 40; k++) { c.strokeStyle = Math.random() < 0.5 ? "#fff" : "#000"; c.beginPath(); const x = Math.random() * n, y = Math.random() * n; c.moveTo(x, y); c.lineTo(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 8); c.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const GRAIN = texturePapier();

/* Facettes : chaque face reçoit sa couleur (pli de papier), légèrement variée. */
function facettes(geo, couleurDe) {
  geo = geo.index ? geo.toNonIndexed() : geo; const p = geo.attributes.position, cols = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let f = 0; f < p.count; f += 3) {
    const cx = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3, cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3, cz = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3;
    c.set(couleurDe(cx, cy, cz)); const v = 0.93 + alea() * 0.12; c.multiplyScalar(v);
    for (let k = 0; k < 3; k++) { cols[(f + k) * 3] = c.r; cols[(f + k) * 3 + 1] = c.g; cols[(f + k) * 3 + 2] = c.b; }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals(); return geo;
}
const matPapier = (extra = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, bumpMap: GRAIN, bumpScale: 0.6, ...extra });

/* ═════════ Ciel, étoiles, lune ═════════ */
{
  const ciel = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { haut: { value: new THREE.Color("#040817") }, horizon: { value: new THREE.Color("#2b4a86") } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform vec3 haut; uniform vec3 horizon; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6+0.05,0.0,1.0); gl_FragColor = vec4(mix(horizon, haut, pow(h,0.7)),1.0); }",
  }));
  scene.add(ciel);
  const n = 1800, pos = new Float32Array(n * 3), tw = new Float32Array(n);
  for (let i = 0; i < n; i++) { const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.92); pos[i * 3] = 470 * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = 470 * Math.cos(ph); pos[i * 3 + 2] = 470 * Math.sin(ph) * Math.sin(th); tw[i] = Math.random() * 6.28; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("tw", new THREE.BufferAttribute(tw, 1));
  const etoiles = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: { temps: { value: 0 } },
    vertexShader: "attribute float tw; uniform float temps; varying float a; void main(){ a = 0.45+0.55*sin(temps*1.7+tw*9.0); gl_PointSize = 1.2+1.6*fract(tw*3.1); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "varying float a; void main(){ vec2 d=gl_PointCoord-0.5; if(dot(d,d)>0.25) discard; gl_FragColor=vec4(vec3(0.9,0.93,1.0)*1.4, a); }",
  }));
  etoiles.userData.anime = (t) => { etoiles.material.uniforms.temps.value = t; };
  scene.add(etoiles); ANIMES.push(etoiles);
}

const DIR_LUNE = new THREE.Vector3(-0.42, 0.36, -1).normalize();
{
  const lune = new THREE.Mesh(new THREE.CircleGeometry(15, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color("#f4f1e4").multiplyScalar(2.2), fog: false }));
  lune.position.copy(DIR_LUNE).multiplyScalar(420); lune.lookAt(0, 0, 0); scene.add(lune);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "varying vec2 vU; void main(){ float d=length(vU-0.5)*2.0; gl_FragColor=vec4(vec3(0.55,0.65,0.9), pow(1.0-clamp(d,0.0,1.0),3.0)*0.45); }" }));
  halo.position.copy(DIR_LUNE).multiplyScalar(425); halo.lookAt(0, 0, 0); scene.add(halo);
}

/* ═════════ Lumières ═════════ */
scene.add(new THREE.HemisphereLight("#5a78bf", "#8fa2c8", 0.55));
const lumLune = new THREE.DirectionalLight("#a9bdf0", 1.35);
lumLune.position.copy(DIR_LUNE).multiplyScalar(40); lumLune.target.position.set(0, 0, 0);
lumLune.castShadow = true; lumLune.shadow.mapSize.set(leger ? 1024 : 2048, leger ? 1024 : 2048);
Object.assign(lumLune.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 }); lumLune.shadow.bias = -0.0006; lumLune.shadow.normalBias = 0.03;
scene.add(lumLune, lumLune.target);
// Lumière d'appoint côté caméra, sans ombre : les plis de papier restent lisibles à contre-jour.
const appoint = new THREE.DirectionalLight("#7d93cf", 0.65); appoint.position.set(4, 6, 12); scene.add(appoint);

/* ═════════ Sol de neige, collines, montagnes ═════════ */
const relief = (x, z) => {
  const d = Math.hypot(x, z);
  return Math.sin(x * 0.21) * Math.cos(z * 0.17) * 0.35 + Math.sin(x * 0.05 + 1.3) * Math.cos(z * 0.06) * 1.4 * clamp((d - 8) / 30) - 0.15;
};
{
  const g = new THREE.PlaneGeometry(400, 400, leger ? 90 : 140, leger ? 90 : 140); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, relief(p.getX(i), p.getZ(i)));
  const sol = new THREE.Mesh(facettes(g, () => "#e6ecf7"), matPapier({ bumpScale: 0.35 }));
  sol.receiveShadow = true; scene.add(sol);
}
const NEIGE_BLANC = "#eef2fa";
function montagne(x, z, r, h, seg = 7) {
  const g = new THREE.ConeGeometry(r, h, seg, 3); g.translate(0, h / 2, 0);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.1 && y < h - 0.1) { p.setX(i, p.getX(i) * (0.85 + alea() * 0.3)); p.setZ(i, p.getZ(i) * (0.85 + alea() * 0.3)); } }
  const m = new THREE.Mesh(facettes(g, (cx, cy) => (cy > h * 0.45 ? NEIGE_BLANC : alea() < 0.5 ? "#5d6f99" : "#7f8fb6")), matPapier());
  m.position.set(x, -0.5, z); m.rotation.y = alea() * 6; scene.add(m); return m;
}
[[-70, -150, 48, 46], [-20, -170, 55, 60], [40, -160, 50, 50], [95, -140, 45, 40], [-125, -120, 40, 34], [150, -125, 42, 36], [10, -120, 30, 26]].forEach(([x, z, r, h]) => montagne(x, z, r, h, 6 + Math.floor(alea() * 3)));
const COLLINE = { x: 15, z: -50 };
montagne(COLLINE.x, COLLINE.z, 16, 7, 8);

/* ═════════ La tour ═════════ */
const TOUR = new THREE.Group(); TOUR.position.set(COLLINE.x, 6.2, COLLINE.z); scene.add(TOUR);
const FENETRES = [];
{
  const pierre = (cx, cy) => (alea() < 0.5 ? "#8a94ad" : "#9aa4bd");
  const corps = new THREE.Mesh(facettes(new THREE.CylinderGeometry(1.5, 1.9, 13, 8, 4), pierre), matPapier()); corps.position.y = 6.5; corps.castShadow = true; TOUR.add(corps);
  const couronne = new THREE.Mesh(facettes(new THREE.CylinderGeometry(1.9, 1.6, 1.2, 8), pierre), matPapier()); couronne.position.y = 13.4; TOUR.add(couronne);
  const toit = new THREE.Mesh(facettes(new THREE.ConeGeometry(2.2, 4.2, 8), (cx, cy) => (cy > 0.6 ? "#1f2f57" : NEIGE_BLANC)), matPapier()); toit.position.y = 16.1; TOUR.add(toit);
  const matFen = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc36b").multiplyScalar(2.6), fog: false });
  for (const [y, ang] of [[4.2, 0.15], [7.6, -0.1], [10.8, 0.25]]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.85), matFen.clone());
    const r = 1.6; f.position.set(Math.sin(ang) * r, y, Math.cos(ang) * r + 0.02); f.rotation.y = ang; TOUR.add(f); FENETRES.push(f);
  }
  const l = new THREE.PointLight("#ffb860", 6, 14, 2); l.position.set(0, 7.6, 2.4); TOUR.add(l); TOUR.userData.lumiere = l;
}

/* ═════════ Sapins en papier plié ═════════ */
function geoSapin() {
  const parts = [];
  const tiers = [[1.25, 1.5, 0.6], [1.0, 1.35, 1.35], [0.75, 1.2, 2.05], [0.48, 1.0, 2.7]];
  for (const [r, h, y] of tiers) {
    const g = new THREE.ConeGeometry(r, h, 6, 2); g.rotateY(alea() * 2); g.translate(0, y + h / 2, 0);
    parts.push(facettes(g, (cx, cy) => (cy > y + h * 0.52 ? (alea() < 0.5 ? "#eef2fa" : "#dfe6f3") : alea() < 0.5 ? "#2b4f78" : "#35608c")));
  }
  const tronc = new THREE.CylinderGeometry(0.12, 0.16, 0.7, 5); tronc.translate(0, 0.35, 0); parts.push(facettes(tronc, () => "#3d2a1a"));
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}
const SAPIN = geoSapin();
{
  const n = leger ? 110 : 180, forets = new THREE.InstancedMesh(SAPIN, matPapier(), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let k = 0;
  while (k < n) {
    const ang = alea() * Math.PI * 2, d = 7 + Math.pow(alea(), 0.8) * 70, x = Math.cos(ang) * d, z = Math.sin(ang) * d - 10;
    if (Math.hypot(x - VISEE.x, z - VISEE.z - 3) < 9) continue;   // autour de la page et de la caméra
    if (Math.abs(x - COLLINE.x * (z / COLLINE.z)) < 4.5 && z < 0 && z > COLLINE.z + 8) continue;  // couloir de vue vers la tour
    const e = 0.8 + alea() * 1.3; p.set(x, relief(x, z) - 0.1, z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), alea() * 6); s.set(e, e * (0.9 + alea() * 0.3), e);
    forets.setMatrixAt(k++, m.compose(p, q, s));
  }
  forets.castShadow = forets.receiveShadow = true; scene.add(forets);
}
/* Le grand sapin et sa branche, d'où pend la page. */
const ATTACHE = new THREE.Vector3(0.55, 3.55, 0.2);
{
  const grand = new THREE.Mesh(SAPIN, matPapier()); grand.scale.set(1.45, 1.6, 1.45); grand.position.set(-2.3, relief(-2.3, -0.9) - 0.1, -0.9); grand.rotation.y = 0.6;
  grand.castShadow = grand.receiveShadow = true; scene.add(grand);
  const b = new THREE.CylinderGeometry(0.035, 0.07, 2.4, 5); b.rotateZ(Math.PI / 2 - 0.12); b.translate(-0.65, 3.62, 0.2);
  const branche = new THREE.Mesh(facettes(b, () => "#4a3522"), matPapier()); branche.castShadow = true; scene.add(branche);
  for (let i = 0; i < 7; i++) { const g = new THREE.ConeGeometry(0.16, 0.5, 4); g.rotateZ(Math.PI / 2 + (alea() - 0.5) * 0.6); g.translate(-1.4 + i * 0.3, 3.6 + (alea() - 0.4) * 0.12, 0.2 + (alea() - 0.5) * 0.2);
    const a = new THREE.Mesh(facettes(g, (cx, cy) => (cy > 3.62 ? NEIGE_BLANC : "#264466")), matPapier()); a.castShadow = true; scene.add(a); }
}
/* Une lanterne en papier, posée dans la neige. */
const LANTERNE = new THREE.Group(); LANTERNE.position.set(1.7, relief(1.7, 1.6), 1.6); scene.add(LANTERNE);
{
  const corps = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.42, 6), new THREE.MeshStandardMaterial({ color: "#f3d9a8", emissive: new THREE.Color("#ffb04a"), emissiveIntensity: 2.4, flatShading: true, roughness: 1 }));
  corps.position.y = 0.26; LANTERNE.add(corps);
  const chap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), new THREE.MeshStandardMaterial({ color: "#2a2a3a", flatShading: true })); chap.position.y = 0.55; LANTERNE.add(chap);
  const l = new THREE.PointLight("#ffaa55", 3.2, 7, 2); l.position.y = 0.4; LANTERNE.add(l); LANTERNE.userData.l = l; LANTERNE.userData.corps = corps;
}

/* ═════════ La page de décembre 2026 ═════════ */
const PAGE_L = 0.82, PAGE_H = 1.06;
function texturePage() {
  const cv = document.createElement("canvas"), W = 640, H = Math.round(640 * PAGE_H / PAGE_L); cv.width = W; cv.height = H; const c = cv.getContext("2d");
  const g = c.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, "#f7efdd"); g.addColorStop(1, "#e2d4b6"); c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(90,70,40,${Math.random() * 0.05})`; c.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5); }
  c.fillStyle = "rgba(60,45,25,.6)"; for (let x = 40; x < W - 30; x += 38) { c.beginPath(); c.arc(x, 26, 7, 0, 7); c.fill(); }
  const serif = '"IM Fell English", Georgia, serif';
  c.fillStyle = "#3a2d1c"; c.textAlign = "center"; c.font = `78px ${serif}`; c.fillText("Décembre", W / 2, 150);
  c.fillStyle = "#8a2f1d"; c.font = `132px ${serif}`; c.fillText("2026", W / 2, 278);
  const jours = ["L", "M", "M", "J", "V", "S", "D"], cw = (W - 80) / 7, y0 = 360;
  c.font = "600 30px Inter, system-ui, sans-serif"; c.fillStyle = "#8a7457"; jours.forEach((j, i) => c.fillText(j, 40 + cw * (i + 0.5), y0));
  c.font = "500 32px Inter, system-ui, sans-serif";
  for (let d = 1; d <= 31; d++) { const k = d + 0, col = k % 7, lig = Math.floor(k / 7), x = 40 + cw * (col + 0.5), y = y0 + 62 + lig * 58;
    if (d === 31) { c.strokeStyle = "#b8892e"; c.lineWidth = 5; c.beginPath(); c.arc(x, y - 11, 27, 0, 7); c.stroke(); c.fillStyle = "#8a2f1d"; } else c.fillStyle = "#5b4a33";
    c.fillText(String(d), x, y); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const PAGE = new THREE.Group(); scene.add(PAGE);
const geoPage = new THREE.PlaneGeometry(PAGE_L, PAGE_H, 16, 20); geoPage.translate(0, -PAGE_H / 2, 0);
const BASE_PAGE = Float32Array.from(geoPage.attributes.position.array);
const matPage = new THREE.MeshStandardMaterial({ map: null, side: THREE.DoubleSide, roughness: 0.9, color: "#ffffff", emissive: new THREE.Color("#3a2a14"), emissiveIntensity: 0.15 });
const feuille = new THREE.Mesh(geoPage, matPage); feuille.castShadow = true; feuille.position.y = -0.42; PAGE.add(feuille);
const ficelle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 4), new THREE.MeshBasicMaterial({ color: "#c9c3b4" })); ficelle.position.y = -0.21; PAGE.add(ficelle);
PAGE.position.copy(ATTACHE);
(document.fonts ? Promise.race([document.fonts.load('80px "IM Fell English"'), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve()).then(() => { matPage.map = texturePage(); matPage.needsUpdate = true; });
function onduler(t, vent, envol) {
  const p = geoPage.attributes.position, a = p.array;
  for (let i = 0; i < p.count; i++) {
    const x0 = BASE_PAGE[i * 3], y0 = BASE_PAGE[i * 3 + 1], d = -y0 / PAGE_H;
    const amp = envol ? 1 : vent;
    const z = Math.sin(t * 1.4 + d * 2.2) * 0.07 * Math.pow(d, 1.4) * amp + Math.sin(x0 * 6 + t * 7.5 + d * 6) * 0.022 * d * amp + (envol ? Math.sin(x0 * 3 + t * 9) * 0.12 * d : 0) + x0 * x0 * 0.12;
    a[i * 3] = x0; a[i * 3 + 1] = y0 + Math.abs(z) * 0.15; a[i * 3 + 2] = z;
  }
  p.needsUpdate = true; geoPage.computeVertexNormals();
}

/* ═════════ Neige ═════════ */
const BOITE = new THREE.Vector3(34, 18, 34);
const neige = (() => {
  const n = leger ? 2600 : 6500, g = new THREE.BufferGeometry(), seed = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) seed[i] = Math.random();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("graine", new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { temps: { value: 0 }, centre: { value: new THREE.Vector3() }, boite: { value: BOITE }, vent: { value: 0 }, echelle: { value: innerHeight * renderer.getPixelRatio() } },
    vertexShader: `attribute vec4 graine; uniform float temps; uniform vec3 centre; uniform vec3 boite; uniform float vent; uniform float echelle; varying float a;
      void main(){
        float vit = 0.55 + graine.w * 0.7;
        vec3 p = graine.xyz * boite;
        p.y -= temps * vit; p.x += temps * vent * (0.6 + graine.w) + sin(temps * 0.7 + graine.y * 40.0) * 0.35;
        p.z += cos(temps * 0.5 + graine.x * 30.0) * 0.3;
        p = mod(p - (centre - boite * 0.5), boite) + (centre - boite * 0.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.035 + graine.w * 0.05) * echelle / -mv.z;
        a = smoothstep(0.0, 2.0, -mv.z) * (1.0 - smoothstep(10.0, 17.0, -mv.z));
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: "varying float a; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard; gl_FragColor = vec4(vec3(0.95,0.97,1.0), a * (1.0 - r * 3.2)); }",
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts); return m;
})();

/* ═════════ Post-traitement : halo, vignette, grain ═════════ */
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: leger ? 2 : 4, type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.6, 0.9); composer.addPass(bloom);
const finition = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, temps: { value: 0 } },
  vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float temps; varying vec2 vU;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + temps) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vU); float v = smoothstep(1.15, 0.35, length(vU - 0.5) * 1.35);
      c.rgb *= mix(0.55, 1.0, v); c.rgb += (h(vU * 900.0) - 0.5) * 0.035; gl_FragColor = c; }`,
});
composer.addPass(finition); composer.addPass(new OutputPass());

/* ═════════ Son : moteur A, le vent suit les rafales ═════════ */
const A = { ctx: null, sortie: null, reverb: null, maitre: null, muet: false, bruit: null, g: null, filtre: null };
const vers = (param, v, t, d = 2) => { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(v, t + d); };
async function demarrerSon() {
  if (A.ctx) { if (A.ctx.state !== "running") await A.ctx.resume().catch(() => {}); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const ctx = (A.ctx = new C()); try { await ctx.resume(); } catch (e) {}
  A.maitre = ctx.createGain(); A.maitre.gain.value = A.muet ? 0 : 1; A.maitre.connect(ctx.destination);
  A.sortie = ctx.createDynamicsCompressor(); A.sortie.threshold.value = -10; A.sortie.connect(A.maitre);
  const n = ctx.sampleRate * 4, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  A.reverb = ctx.createConvolver(); A.reverb.buffer = b; const rg = ctx.createGain(); rg.gain.value = 0.5; A.reverb.connect(rg); rg.connect(A.sortie);
  const nb = ctx.sampleRate * 3; A.bruit = ctx.createBuffer(1, nb, ctx.sampleRate); const d = A.bruit.getChannelData(0); for (let i = 0; i < nb; i++) d[i] = Math.random() * 2 - 1;
  const sec = ctx.createGain(); sec.gain.value = 0; sec.connect(A.sortie); sec.connect(A.reverb); vers(sec.gain, 1, ctx.currentTime, 4);
  const g = (A.g = {}); ["nappe", "scint", "cloches", "vent"].forEach((k) => { g[k] = ctx.createGain(); g[k].gain.value = 0; g[k].connect(sec); });
  const filtre = (A.filtre = ctx.createBiquadFilter()); filtre.type = "lowpass"; filtre.frequency.value = 900; filtre.Q.value = 0.4; filtre.connect(g.nappe);
  [155.56, 196.0, 233.08, 311.13].forEach((hz) => [-7, 7].forEach((det) => { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz; o.detune.value = det; const v = ctx.createGain(); v.gain.value = 0.045; o.connect(v); v.connect(filtre); o.start(); }));
  { const o = ctx.createOscillator(); o.frequency.value = 77.78; const v = ctx.createGain(); v.gain.value = 0.25; o.connect(v); v.connect(g.nappe); o.start(); }
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05; const lg = ctx.createGain(); lg.gain.value = 250; lfo.connect(lg); lg.connect(filtre.frequency); lfo.start();
  [1244.5, 1568.0, 1864.7, 2489.0].forEach((hz, i) => { const o = ctx.createOscillator(); o.frequency.value = hz; const v = ctx.createGain(); v.gain.value = 0; const l = ctx.createOscillator(); l.frequency.value = 0.13 + i * 0.07; const lg2 = ctx.createGain(); lg2.gain.value = 0.012; l.connect(lg2); lg2.connect(v.gain); o.connect(v); v.connect(g.scint); o.start(); l.start(); });
  { const s = ctx.createBufferSource(); s.buffer = A.bruit; s.loop = true; const f = (A.filtreVent = ctx.createBiquadFilter()); f.type = "bandpass"; f.Q.value = 1.3; f.frequency.value = 600;
    const v = ctx.createGain(); v.gain.value = 0.3; s.connect(f); f.connect(v); v.connect(g.vent); s.start(); }
  const NOTES = [311.13, 349.23, 392.0, 466.16, 523.25].flatMap((hz) => [hz * 2, hz * 4]);
  let prochaine = ctx.currentTime + 2;
  setInterval(() => { while (prochaine < ctx.currentTime + 0.5) { cloche(prochaine, NOTES[Math.floor(Math.random() * NOTES.length)], 0.06, g.cloches); prochaine += A.densite * (0.4 + Math.random() * 1.2); } }, 100);
  A.densite = 1.1; doser({ nappe: 0.55, filtre: 900, scint: 0.7, cloches: 0.55, densite: 1.1 }, 0.1);
}
function doser(d, duree) { const t = A.ctx.currentTime; vers(A.g.nappe.gain, d.nappe, t, duree); vers(A.filtre.frequency, d.filtre, t, duree); vers(A.g.scint.gain, d.scint, t, duree); vers(A.g.cloches.gain, d.cloches, t, duree); A.densite = d.densite; }
function cloche(t, hz, gain = 0.06, sortie) {
  const ctx = A.ctx, c = ctx.createOscillator(); c.frequency.value = hz; const m = ctx.createOscillator(); m.frequency.value = hz * 3.5; const mg = ctx.createGain(); mg.gain.setValueAtTime(hz * 1.1, t); mg.gain.exponentialRampToValueAtTime(1, t + 2.3); m.connect(mg); mg.connect(c.frequency);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(gain, t + 0.005); e.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; c.connect(e); if (p) { p.pan.value = Math.random() * 1.6 - 0.8; e.connect(p); p.connect(sortie || A.sortie); } else e.connect(sortie || A.sortie);
  if (!sortie) { const r = ctx.createGain(); r.gain.value = 0.8; e.connect(r); r.connect(A.reverb); }
  c.start(t); m.start(t); c.stop(t + 3.5); m.stop(t + 3.5);
}
function bref(t, { f = 3000, q = 1, g = 0.2, d = 0.03, type = "bandpass", vers: cible } = {}) {
  const ctx = A.ctx, s = ctx.createBufferSource(); s.buffer = A.bruit; const fi = ctx.createBiquadFilter(); fi.type = type; fi.frequency.value = f; fi.Q.value = q; if (cible) fi.frequency.exponentialRampToValueAtTime(cible, t + d);
  const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + Math.min(0.02, d / 4)); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(fi); fi.connect(e); e.connect(A.sortie); const r = ctx.createGain(); r.gain.value = 0.4; e.connect(r); r.connect(A.reverb); s.start(t, Math.random()); s.stop(t + d + 0.05);
}
function sonEnvol() {
  if (!A.ctx) return; const t = A.ctx.currentTime;
  cloche(t, 1760, 0.05); bref(t, { f: 5000, q: 4, g: 0.12, d: 0.02 });
  for (let k = 0; k < 26; k++) bref(t + 0.05 + Math.random() * 0.5, { f: 1800 + Math.random() * 4000, q: 3, g: 0.05 + Math.random() * 0.08, d: 0.015 + Math.random() * 0.03 });
  bref(t + 0.2, { f: 400, q: 1.5, g: 0.18, d: 2.2, vers: 5500 });
  [622.25, 783.99, 932.33].forEach((hz, k) => cloche(t + 1.4 + k * 0.14, hz * 2, 0.07));
  doser({ nappe: 0.62, filtre: 1250, scint: 0.9, cloches: 0.75, densite: 0.7 }, 5);
}

/* ═════════ Caméra, vent, page : la boucle ═════════ */
const souris = { x: 0, y: 0, cx: 0, cy: 0 };
const etat = { phase: "attente", t0: 0, envolT: 0, posCam: new THREE.Vector3(), viseCam: new THREE.Vector3() };
function rafale(t) {
  // Vent de fond + rafales périodiques (toutes les 9 s environ), lisses et sans fin.
  const fond = 0.45 + 0.15 * Math.sin(t * 0.37) + 0.1 * Math.sin(t * 0.93 + 1.2);
  const r = Math.pow(Math.max(0, Math.sin(t * 0.7 + 0.4 * Math.sin(t * 0.19))), 6) * 0.9;
  return fond + r;
}
function cameraBoucle(t) {
  const a = -0.22 + 0.2 * Math.sin((t / 38) * Math.PI * 2), r = 6.6 + 0.7 * Math.sin((t / 53) * Math.PI * 2), h = 2.35 + 0.35 * Math.sin((t / 29) * Math.PI * 2);
  return new THREE.Vector3(VISEE.x + Math.sin(a) * r + souris.cx * 0.5, h + souris.cy * 0.3, VISEE.z + Math.cos(a) * r);
}
let chemin = null;
function lancerEnvol() {
  const fen = new THREE.Vector3(); FENETRES[1].getWorldPosition(fen);
  const devant = fen.clone().add(new THREE.Vector3(0.35, 0.75, 1.0));
  chemin = new THREE.CatmullRomCurve3([ATTACHE.clone().add(new THREE.Vector3(0, -0.4, 0)), new THREE.Vector3(0.9, 6.5, -2), new THREE.Vector3(4, 12, -14), new THREE.Vector3(9.5, 15, -32), devant]);
  etat.phase = "envol"; etat.envolT = 0; ficelle.visible = false; sonEnvol();
  legende(""); indice("");
}
const DUREE_ENVOL = 7.5;
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
renderer.domElement.addEventListener("click", (ev) => {
  if (etat.phase !== "boucle") return;
  ptr.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera);
  const touche = ray.intersectObject(feuille).length > 0;
  if (touche || tactile) lancerEnvol();
});
renderer.domElement.addEventListener("pointermove", (ev) => {
  if (!tactile && !reduit) { souris.x = (ev.clientX / innerWidth - 0.5) * 2; souris.y = -(ev.clientY / innerHeight - 0.5) * 2; }
  if (etat.phase === "boucle") { ptr.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera); renderer.domElement.style.cursor = ray.intersectObject(feuille).length ? "pointer" : "default"; }
});
addEventListener("keydown", (ev) => { if ((ev.key === "Enter" || ev.key === " ") && etat.phase === "boucle") { ev.preventDefault(); lancerEnvol(); } });

function legende(t) { const l = $("#legende"); if (!t) { l.classList.remove("vu"); return; } l.textContent = t; requestAnimationFrame(() => l.classList.add("vu")); }
function indice(t) { const i = $("#indice"); if (!t) { i.classList.remove("vu"); return; } i.textContent = t; i.classList.add("vu"); }
let minuteurs = [];
function demarrerBoucle() {
  minuteurs.forEach(clearTimeout); minuteurs = [];
  etat.phase = "boucle"; etat.t0 = horloge.getElapsedTime(); ficelle.visible = true; PAGE.position.copy(ATTACHE); PAGE.rotation.set(0, 0, 0); PAGE.scale.setScalar(1); FENETRES[1].material.color.set("#ffc36b").multiplyScalar(2.6);
  minuteurs.push(setTimeout(() => legende("Et si on quittait 2026 autrement ?"), 2200));
  minuteurs.push(setTimeout(() => { if (etat.phase === "boucle") indice(tactile ? "Touchez la page du calendrier" : "Cliquez sur la page du calendrier"); }, 8000));
}

const horloge = new THREE.Clock();
let fpsN = 0, fpsT = 0; window.__fps = 0;
function image() {
  const brut = horloge.getDelta(), dt = Math.min(0.05, brut) * (window.__acc || 1), t = horloge.getElapsedTime();
  fpsN++; fpsT += brut; if (fpsT > 1) { window.__fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0; }
  souris.cx = lerp(souris.cx, souris.x, 1 - Math.exp(-1.5 * dt)); souris.cy = lerp(souris.cy, souris.y, 1 - Math.exp(-1.5 * dt));
  const vent = reduit ? 0.5 : rafale(t);
  ANIMES.forEach((o) => o.userData.anime?.(t));
  neige.uniforms.temps.value = t; neige.uniforms.vent.value = 0.4 + vent * 1.2;
  finition.uniforms.temps.value = t % 10;
  const fl = 0.85 + 0.1 * Math.sin(t * 11) + 0.06 * Math.sin(t * 23.7); LANTERNE.userData.l.intensity = 3.2 * fl; LANTERNE.userData.corps.material.emissiveIntensity = 2.4 * fl;

  if (etat.phase === "envol") {
    etat.envolT += dt; window.__envol = etat.envolT; const u = clamp(etat.envolT / DUREE_ENVOL), e = easeIO(u);
    PAGE.position.copy(chemin.getPointAt(e)); PAGE.rotation.set(Math.sin(etat.envolT * 2.3) * 0.9 * (1 - u), etat.envolT * 1.1 * (1 - u * 0.6), Math.sin(etat.envolT * 3.1) * 0.6 * (1 - u));
    PAGE.scale.setScalar(lerp(1, 0.55, lisse((u - 0.7) / 0.3)));
    onduler(t, 1, u < 0.92);
    // La caméra suit la page, avec un temps de retard, puis cadre la fenêtre.
    const fen = new THREE.Vector3(); FENETRES[1].getWorldPosition(fen);
    const cible = PAGE.position.clone().add(new THREE.Vector3(-1.2 + u * 0.4, 1.6 - u * 1.4, 4.5 + u * 5.5));
    etat.posCam.lerp(cible, 1 - Math.exp(-1.6 * dt)); etat.viseCam.lerp(u > 0.75 ? fen : PAGE.position, 1 - Math.exp(-2.5 * dt));
    if (u >= 1) { const k = clamp((etat.envolT - DUREE_ENVOL) / 1.2); FENETRES[1].material.color.set("#ffc36b").multiplyScalar(2.6 + 4 * k); TOUR.userData.lumiere.intensity = 6 + 14 * k; }
    if (etat.envolT > DUREE_ENVOL + 1.4 && !$("#fin").classList.contains("vu")) { $("#fin").classList.add("vu"); $("#rejouer").focus({ preventScroll: true }); }
  } else {
    const tl = t - (etat.t0 || 0);
    onduler(t, 0.35 + vent * 0.9, false);
    PAGE.rotation.set(Math.sin(t * 1.1) * 0.05 * vent, Math.sin(t * 0.6) * 0.25 * vent, Math.sin(t * 0.9 + 0.5) * 0.09 * vent);
    // Ouverture : la caméra descend du ciel étoilé vers la page (6 s), puis entre dans la boucle.
    const boucle = cameraBoucle(t), ouv = etat.phase === "boucle" ? easeIO(tl / 6) : 0;
    const haut = new THREE.Vector3(VISEE.x - 1, 9, VISEE.z + 14);
    etat.posCam.copy(haut.lerp(boucle, ouv)); etat.viseCam.copy(new THREE.Vector3(VISEE.x - 2, 12, VISEE.z - 30).lerp(VISEE, lisse(ouv * 1.15)));
  }
  camera.position.copy(etat.posCam); camera.lookAt(etat.viseCam);
  neige.uniforms.centre.value.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(8));
  lumLune.position.copy(camera.position).add(DIR_LUNE.clone().multiplyScalar(40)); lumLune.target.position.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
  if (A.ctx && A.g) { const at = A.ctx.currentTime; A.g.vent.gain.setTargetAtTime(0.12 + vent * 0.45 + (etat.phase === "envol" ? 0.3 : 0), at, 0.3); A.filtreVent.frequency.setTargetAtTime(420 + vent * 700, at, 0.3); }
  composer.render(dt);
  requestAnimationFrame(image);
}

/* ═════════ Interface ═════════ */
$("#commencer").addEventListener("click", async () => { await demarrerSon(); $("#entree").classList.add("parti"); demarrerBoucle(); });
$("#rejouer").addEventListener("click", async () => { await demarrerSon(); $("#fin").classList.remove("vu"); doser({ nappe: 0.55, filtre: 900, scint: 0.7, cloches: 0.55, densite: 1.1 }, 2); demarrerBoucle(); });
$("#son").addEventListener("click", () => {
  A.muet = !A.muet; const b = $("#son"); b.textContent = A.muet ? "🔇" : "🔊"; b.setAttribute("aria-label", A.muet ? "Remettre le son" : "Couper le son"); b.title = b.getAttribute("aria-label");
  if (A.maitre) vers(A.maitre.gain, A.muet ? 0 : 1, A.ctx.currentTime, 0.2);
});
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  neige.uniforms.echelle.value = innerHeight * renderer.getPixelRatio();
});
etat.posCam.set(VISEE.x - 1, 9, VISEE.z + 14); etat.viseCam.set(VISEE.x - 2, 12, VISEE.z - 30);
requestAnimationFrame(image);
