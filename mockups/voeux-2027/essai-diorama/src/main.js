/*
 * Vœux 2027 — essai « diorama » du temps 3, « Quitter 2026 ».
 * Le décor de l'image de référence (papier découpé) rebâti en 3D : chaque
 * élément est une FEUILLE découpée posée à sa profondeur, avec une tranche,
 * de vraies ombres portées d'une couche sur l'autre, la neige qui tombe entre
 * les couches et un flou de profondeur de photo de maquette. Vu depuis la
 * caméra de référence, l'ensemble recompose l'image ; dès que la caméra bouge,
 * les couches glissent les unes devant les autres.
 * La caméra ne tourne pas autour (un décor de théâtre vu de côté montre ses
 * tranches) : elle glisse, s'approche et traverse les couches.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { A, vers, demarrerSon, doser, cloche, bref } from "./son.js";

const $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const lisse = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const easeIO = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const tactile = matchMedia("(pointer: coarse)").matches;
const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
const leger = tactile || Math.min(innerWidth, innerHeight) < 700;

/* ═════════ Rendu ═════════ */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, leger ? 1.25 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
$("#scene").prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#0b1836");

/* Caméra de référence : vue d'elle, le diorama recompose l'image d'origine (cadre 16:9). */
const FOV = 30, CAM_Z = 12, TAN = Math.tan((FOV / 2) * Math.PI / 180);
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.05, 200);
const cadreH = (z) => 2 * (CAM_Z - z) * TAN, cadreL = (z) => cadreH(z) * 16 / 9;
/* (u, v) dans l'image de référence, de 0 à 1 depuis le coin haut gauche → point du monde à la profondeur z. */
const monde = (u, v, z) => new THREE.Vector3((u - 0.5) * cadreL(z), (0.5 - v) * cadreH(z), z);

/* Grain du papier, pour le relief de toutes les feuilles. */
function texturePapier(n = 256) {
  const cv = document.createElement("canvas"); cv.width = cv.height = n; const c = cv.getContext("2d"); const img = c.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = 128 + (Math.random() - 0.5) * 60; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  c.putImageData(img, 0, 0); c.globalAlpha = 0.18; for (let k = 0; k < 60; k++) { c.strokeStyle = Math.random() < 0.5 ? "#fff" : "#000"; c.beginPath(); const x = Math.random() * n, y = Math.random() * n; c.moveTo(x, y); c.lineTo(x + (Math.random() - 0.5) * 50, y + (Math.random() - 0.5) * 6); c.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const GRAIN = texturePapier();

/* ═════════ Lumières : une lune basse et douce, devant à gauche, qui projette les couches les unes sur les autres ═════════ */
scene.add(new THREE.HemisphereLight("#dfe7ff", "#b9c4e0", 1.9));
const lumiere = new THREE.DirectionalLight("#fff3e0", 1.7);
lumiere.position.set(-7, 9, 16); lumiere.target.position.set(0, 0, -4);
lumiere.castShadow = true; lumiere.shadow.mapSize.set(leger ? 1536 : 3072, leger ? 1536 : 3072);
Object.assign(lumiere.shadow.camera, { left: -14, right: 14, top: 10, bottom: -10, near: 2, far: 50 });
lumiere.shadow.bias = -0.0004; lumiere.shadow.radius = 6;
scene.add(lumiere, lumiere.target);

/* ═════════ Les feuilles ═════════ */
const chargeur = new THREE.TextureLoader();
const FEUILLES = [];
/*
 * Une feuille texturée : plan découpé selon la transparence de l'image, une
 * tranche derrière (le même dessin, assombri, décalé d'un souffle) et une
 * ombre portée qui suit la découpe.
 */
function feuille(nom, { u, v, z, haut, ancre = "centre", emissif = 0, tranche: avecTranche = true }) {
  const g = new THREE.Group(); scene.add(g);
  const tex = chargeur.load(`medias/${nom}.webp`, (t) => {
    const ratio = t.image.width / t.image.height, h = haut * cadreH(z), w = h * ratio;
    const geo = new THREE.PlaneGeometry(w, h); const dy = ancre === "bas" ? h / 2 : ancre === "haut" ? -h / 2 : 0, dx = ancre === "gauche" ? w / 2 : 0; geo.translate(dx, dy, 0);
    const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 1, bumpMap: GRAIN, bumpScale: 0.8, transparent: true, emissive: emissif ? new THREE.Color("#ffffff") : new THREE.Color(0), emissiveMap: emissif ? t : null, emissiveIntensity: emissif });
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true;
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.5 });
    const tranche = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, color: "#34405a", transparent: true }));
    tranche.position.z = -0.022; tranche.visible = avecTranche; g.add(tranche, m); g.userData.mats = [mat, tranche.material];
  });
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  g.position.copy(monde(u, v, z)); g.userData.z = z; FEUILLES.push(g); return g;
}
/* Une feuille dessinée par le code : une colline au bord ondulé, découpée dans un papier épais. */
function colline({ z, v, ondes, couleur, largeur = 3.2, epaisseur = 0.06 }) {
  const L = cadreL(z) * largeur, H = cadreH(z), y0 = (0.5 - v) * H, bas = -H * 1.2, s = new THREE.Shape();
  s.moveTo(-L / 2, bas);
  const n = 90; for (let i = 0; i <= n; i++) { const x = -L / 2 + (L * i) / n, u = x / cadreL(z) + 0.5; let y = y0; for (const [a, f, p] of ondes) y += a * H * Math.sin(u * f * Math.PI * 2 + p); s.lineTo(x, y); }
  s.lineTo(L / 2, bas); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: epaisseur, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 4 });
  geo.translate(0, 0, -epaisseur);
  const mat = new THREE.MeshStandardMaterial({ color: couleur, roughness: 1, bumpMap: GRAIN, bumpScale: 1.2, transparent: true });
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25);
  const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.position.z = z; scene.add(m);
  m.userData.z = z; m.userData.mats = [mat]; FEUILLES.push(m); return m;
}

// Le ciel : une grande feuille bleu nuit piquée d'étoiles, loin derrière.
{
  const z = -16, t = chargeur.load("medias/ciel.jpg"); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(cadreL(z) * 1.6, cadreH(z) * 1.6), new THREE.MeshStandardMaterial({ map: t, roughness: 1, bumpMap: GRAIN, bumpScale: 0.5 }));
  m.position.z = z; m.receiveShadow = true; scene.add(m);
}
const LUNE = feuille("lune", { u: 0.66, v: 0.19, z: -13, haut: 0.2, emissif: 0.35 });
const MONTAGNE = feuille("montagne", { u: 0.95, v: 1.05, z: -6.6, haut: 0.88, ancre: "bas" });
const TOUR = feuille("tour", { u: 0.815, v: 0.66, z: -7.6, haut: 0.62, ancre: "bas" });
colline({ z: -5.2, v: 0.71, couleur: "#1f3560", ondes: [[0.025, 1.3, 0.4], [0.012, 3.1, 1.7], [0.006, 7.3, 0.2]] });
const SAPINS = feuille("sapins", { u: 0.58, v: 0.91, z: -4.1, haut: 0.33, ancre: "bas", tranche: false });
colline({ z: -2.6, v: 0.8, couleur: "#ece3cf", ondes: [[0.04, 1.05, 2.2], [0.018, 2.4, 0.3], [0.006, 6.1, 1.1]], epaisseur: 0.09 });
colline({ z: -1.2, v: 0.91, couleur: "#f2eadb", ondes: [[0.03, 0.8, 0.9], [0.015, 2.9, 2.6]], epaisseur: 0.09 });
const GRAND = feuille("grand-sapin", { u: 0.035, v: 1.08, z: -0.4, haut: 1.12, ancre: "bas" });
const BRANCHE = feuille("branche", { u: -0.03, v: 0.24, z: 0.9, haut: 0.5, ancre: "gauche" });

/* Les fenêtres de la tour (relevées sur l'image de la tour) : des lueurs dorées qui respirent. */
const FENETRES = [[0.501, 0.337], [0.5, 0.606]];
const LUEURS = [];
{
  const haut = 0.62 * cadreH(-7.6), larg = haut * (391 / 1600), base = monde(0.815, 0.66, -7.6);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffbf62").multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const [fu, fv] of FENETRES) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(larg * 0.06, haut * 0.034), mat.clone());
    q.position.set(base.x + (fu - 0.5) * larg, base.y + (1 - fv) * haut, -7.6 + 0.01); scene.add(q); LUEURS.push(q);
  }
  const l = new THREE.PointLight("#ffb257", 4, 6, 2); l.position.set(base.x, base.y + haut * 0.5, -6.8); scene.add(l); LUEURS.lumiere = l;
}
const FENETRE_CIBLE = () => LUEURS[1].position.clone();

/* ═════════ Le bloc de calendrier : un en-tête bleu, des feuillets, et la page de décembre qui se détachera ═════════ */
const PAD = new THREE.Group(); scene.add(PAD);
const PAD_L = 1.25, PAD_H = 1.45, ENTETE = 0.24, Z_PAD = 1.0;
PAD.position.copy(monde(0.31, 0.47, Z_PAD));
function textureFeuillet(page) {
  const W = 512, H = Math.round(512 * (PAD_H - ENTETE) / PAD_L), cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d");
  c.fillStyle = "#f3ecdd"; c.fillRect(0, 0, W, H); for (let i = 0; i < 6000; i++) { c.fillStyle = `rgba(90,70,40,${Math.random() * 0.05})`; c.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5); }
  if (page) {
    const serif = '"IM Fell English", Georgia, serif'; c.textAlign = "center"; c.fillStyle = "#1f3560"; c.font = `64px ${serif}`; c.fillText("Décembre", W / 2, 96);
    c.fillStyle = "#8a6a24"; c.font = `96px ${serif}`; c.fillText("2026", W / 2, 190);
    const cw = (W - 70) / 7, y0 = 262; c.font = "600 24px Inter, system-ui, sans-serif"; c.fillStyle = "#6a7590"; ["L", "M", "M", "J", "V", "S", "D"].forEach((j, i) => c.fillText(j, 35 + cw * (i + 0.5), y0));
    c.font = "500 26px Inter, system-ui, sans-serif";
    for (let d = 1; d <= 31; d++) { const col = d % 7, lig = Math.floor(d / 7), x = 35 + cw * (col + 0.5), y = y0 + 48 + lig * 44;
      if (d === 31) { c.strokeStyle = "#b8892e"; c.lineWidth = 4; c.beginPath(); c.arc(x, y - 9, 21, 0, 7); c.stroke(); c.fillStyle = "#8a6a24"; } else c.fillStyle = "#2b3c62";
      c.fillText(String(d), x, y); }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const matPapierCreme = (map) => new THREE.MeshStandardMaterial({ map, roughness: 1, bumpMap: GRAIN, bumpScale: 0.6, side: THREE.DoubleSide });
{
  // En-tête bleu nuit, percé, d'où part la ficelle.
  const eg = new THREE.BoxGeometry(PAD_L, ENTETE, 0.06); eg.translate(0, -ENTETE / 2, 0);
  const ent = new THREE.Mesh(eg, new THREE.MeshStandardMaterial({ color: "#23396a", roughness: 1, bumpMap: GRAIN, bumpScale: 1 })); ent.receiveShadow = true; PAD.add(ent);
  const trou = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), new THREE.MeshBasicMaterial({ color: "#0b1530" })); trou.position.set(0, -0.07, 0.031); PAD.add(trou);
  // Les feuillets de dessous (le bloc), légèrement décalés.
  const dessous = textureFeuillet(false);
  for (let k = 1; k <= 4; k++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(PAD_L * 0.985, PAD_H - ENTETE), matPapierCreme(dessous)); f.position.set(0, -ENTETE - (PAD_H - ENTETE) / 2 - k * 0.004, -0.01 * k); f.receiveShadow = true; PAD.add(f); }
}
const ficelle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 4), new THREE.MeshStandardMaterial({ color: "#d8d0bd", roughness: 1 })); scene.add(ficelle);
const ACCROCHE = monde(0.305, 0.255, Z_PAD - 0.05);
// La page de décembre : maillage souple, attaché par son bord haut sous l'en-tête.
const PAGE = new THREE.Group(); PAD.add(PAGE); PAGE.position.set(0, -ENTETE, 0.012);
const geoPage = new THREE.PlaneGeometry(PAD_L, PAD_H - ENTETE, 18, 20); geoPage.translate(0, -(PAD_H - ENTETE) / 2, 0);
const BASE = Float32Array.from(geoPage.attributes.position.array);
const matPage = matPapierCreme(textureFeuillet(false));
// Le bloc ne projette pas d'ombre : posée loin derrière sur la neige, elle se lisait comme un rectangle gris. La page en projette une pendant l'envol.
const page = new THREE.Mesh(geoPage, matPage); page.receiveShadow = true; PAGE.add(page);
(document.fonts ? Promise.race([document.fonts.load('64px "IM Fell English"'), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve()).then(() => { matPage.map = textureFeuillet(true); matPage.needsUpdate = true; });
function onduler(t, vent, libre) {
  const p = geoPage.attributes.position, a = p.array, H = PAD_H - ENTETE;
  for (let i = 0; i < p.count; i++) {
    const x0 = BASE[i * 3], y0 = BASE[i * 3 + 1], d = Math.max(0, -y0 / H);
    let z = Math.sin(t * 1.5 + d * 2.4) * 0.05 * Math.pow(d, 1.6) * vent + Math.sin(x0 * 5 + t * 6.5 + d * 5) * 0.018 * d * vent + d * d * 0.05 * vent;
    if (libre) z += Math.sin(x0 * 2.5 + t * 8) * 0.14 * d + Math.sin(t * 5 + d * 3) * 0.08;
    a[i * 3] = x0; a[i * 3 + 1] = y0; a[i * 3 + 2] = z;
  }
  p.needsUpdate = true; geoPage.computeVertexNormals();
}

/* ═════════ Neige, entre les couches ═════════ */
const neige = (() => {
  const n = leger ? 2200 : 5000, g = new THREE.BufferGeometry(), seed = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) seed[i] = Math.random();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("graine", new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { temps: { value: 0 }, vent: { value: 0.3 }, echelle: { value: innerHeight * renderer.getPixelRatio() } },
    vertexShader: `attribute vec4 graine; uniform float temps; uniform float vent; uniform float echelle; varying float a;
      void main(){
        vec3 boite = vec3(30.0, 14.0, 20.0), coin = vec3(-15.0, -7.0, -15.0);
        vec3 p = graine.xyz * boite;
        p.y -= temps * (0.35 + graine.w * 0.45); p.x += temps * vent * (0.4 + graine.w) + sin(temps * 0.7 + graine.y * 40.0) * 0.25;
        p = mod(p, boite) + coin;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.03 + graine.w * 0.035) * echelle / -mv.z;
        a = smoothstep(0.4, 2.0, -mv.z);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: "varying float a; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard; gl_FragColor = vec4(vec3(0.97,0.95,0.9), a * (1.0 - r * 2.5)); }",
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts); return m;
})();

/* ═════════ Post-traitement : flou de maquette, halo, vignette, grain ═════════ */
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: leger ? 2 : 4, type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
/* Flou de maquette (« tilt-shift ») : net sur une bande autour de la page, de plus en plus flou en s'en éloignant, comme une photo de diorama prise de près. */
const flou = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, centre: { value: 0.5 }, rayon: { value: leger ? 0.0 : 0.0042 }, ratio: { value: innerWidth / innerHeight } },
  vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float centre; uniform float rayon; uniform float ratio; varying vec2 vU;
    void main(){
      float k = smoothstep(0.16, 0.62, abs(vU.y - centre)) * rayon;
      if (k < 0.0002) { gl_FragColor = texture2D(tDiffuse, vU); return; }
      vec4 s = vec4(0.0); float n = 0.0;
      for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996; float r = sqrt(float(i) + 0.5) / 4.0;
        vec2 o = vec2(cos(a) / ratio, sin(a)) * r * k * 3.0; s += texture2D(tDiffuse, vU + o); n += 1.0; }
      gl_FragColor = s / n; }`,
});
if (!leger) composer.addPass(flou);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.35, 0.5, 0.92));
const finition = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, temps: { value: 0 } },
  vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float temps; varying vec2 vU;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + temps) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vU); float v = smoothstep(1.2, 0.4, length(vU - 0.5) * 1.3);
      c.rgb *= mix(0.62, 1.0, v); c.rgb += (h(vU * 900.0) - 0.5) * 0.03; gl_FragColor = c; }`,
});
composer.addPass(finition); composer.addPass(new OutputPass());

/* ═════════ Mouvement ═════════ */
const souris = { x: 0, y: 0, cx: 0, cy: 0 };
const etat = { phase: "attente", t0: 0, envolT: 0, pos: new THREE.Vector3(0, 1.5, 19), vise: new THREE.Vector3(0, 0.6, 0) };
const portrait = () => clamp((1.3 - innerWidth / innerHeight) / 0.8);
function rafale(t) { return 0.45 + 0.15 * Math.sin(t * 0.37) + 0.1 * Math.sin(t * 0.93 + 1.2) + Math.pow(Math.max(0, Math.sin(t * 0.7 + 0.4 * Math.sin(t * 0.19))), 6) * 0.9; }
/* La boucle : la caméra respire devant le diorama (glisse, monte, s'approche) ; sur un écran étroit, elle se cale sur la page. */
function cameraBoucle(t) {
  const px = lerp(0, PAD.position.x * 0.75, portrait());
  const pos = new THREE.Vector3(px + Math.sin((t / 23) * Math.PI * 2) * 0.55 + souris.cx * 0.7, Math.sin((t / 17) * Math.PI * 2) * 0.22 + souris.cy * 0.35, CAM_Z + Math.sin((t / 31) * Math.PI * 2) * 0.7);
  return { pos, vise: new THREE.Vector3(px * 0.9, 0, -2) };
}
let chemin = null, cheminCam = null;
const DUREE_ENVOL = 8;
function lancerEnvol() {
  etat.phase = "envol"; etat.envolT = 0; page.castShadow = true;
  const depart = new THREE.Vector3(); PAGE.getWorldPosition(depart);
  PAD.remove(PAGE); scene.add(PAGE); PAGE.position.copy(depart);
  const f = FENETRE_CIBLE().add(new THREE.Vector3(0, -0.05, 0.25));
  chemin = new THREE.CatmullRomCurve3([depart, depart.clone().add(new THREE.Vector3(0.6, 1.4, -0.6)), new THREE.Vector3(depart.x * 0.2 + f.x * 0.3, 2.6, -2.2), new THREE.Vector3(f.x - 0.4, f.y + 0.8, -5.2), f]);
  cheminCam = new THREE.CatmullRomCurve3([etat.pos.clone(), new THREE.Vector3(etat.pos.x * 0.6, 0.9, 8.5), new THREE.Vector3(f.x * 0.45, f.y * 0.6 + 0.4, 2.5), new THREE.Vector3(f.x - 0.1, f.y + 0.1, -3.4 + portrait() * 2.2)]);
  if (A.ctx) {
    const t = A.ctx.currentTime;
    bref(t, { f: 900, q: 2, g: 0.25, d: 0.35, vers: 4200 });             // la page se déchire au pointillé
    for (let k = 0; k < 18; k++) bref(t + k * 0.017, { f: 2500 + Math.random() * 2500, q: 5, g: 0.08, d: 0.02 });
    for (let k = 0; k < 24; k++) bref(t + 0.3 + Math.random() * 0.6, { f: 1800 + Math.random() * 4000, q: 3, g: 0.04 + Math.random() * 0.07, d: 0.015 + Math.random() * 0.03 });
    bref(t + 0.4, { f: 400, q: 1.5, g: 0.16, d: 2.6, vers: 5500 });
    [622.25, 783.99, 932.33].forEach((hz, k) => cloche(t + 1.6 + k * 0.14, hz * 2, 0.07));
    doser({ nappe: 0.62, filtre: 1250, scint: 0.9, cloches: 0.75, densite: 0.7 }, 5);
  }
  legende(""); indice("");
}
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
const surPage = (ev) => { ptr.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera); return ray.intersectObjects(PAD.children, true).length > 0; };
renderer.domElement.addEventListener("click", (ev) => { if (etat.phase === "boucle" && (surPage(ev) || tactile)) lancerEnvol(); });
renderer.domElement.addEventListener("pointermove", (ev) => {
  if (!tactile && !reduit) { souris.x = (ev.clientX / innerWidth - 0.5) * 2; souris.y = -(ev.clientY / innerHeight - 0.5) * 2; }
  if (etat.phase === "boucle") renderer.domElement.style.cursor = surPage(ev) ? "pointer" : "default";
});
addEventListener("keydown", (ev) => { if ((ev.key === "Enter" || ev.key === " ") && etat.phase === "boucle") { ev.preventDefault(); lancerEnvol(); } });

function legende(t) { const l = $("#legende"); if (!t) { l.classList.remove("vu"); return; } l.textContent = t; requestAnimationFrame(() => l.classList.add("vu")); }
function indice(t) { const i = $("#indice"); if (!t) { i.classList.remove("vu"); return; } i.textContent = t; i.classList.add("vu"); }
let minuteurs = [];
function demarrerBoucle() {
  minuteurs.forEach(clearTimeout); minuteurs = [];
  if (PAGE.parent !== PAD) { scene.remove(PAGE); PAD.add(PAGE); }
  PAGE.position.set(0, -ENTETE, 0.012); PAGE.rotation.set(0, 0, 0); PAGE.scale.setScalar(1); page.castShadow = false;
  etat.phase = "boucle"; etat.t0 = horloge.getElapsedTime(); etat.pos.set(0, 1.5, 19); etat.vise.set(0, 0.6, 0);
  LUEURS.forEach((q) => q.material.color.set("#ffbf62").multiplyScalar(2.2)); LUEURS.lumiere.intensity = 4;
  minuteurs.push(setTimeout(() => legende("Et si on quittait 2026 autrement ?"), 2400));
  minuteurs.push(setTimeout(() => { if (etat.phase === "boucle") indice(tactile ? "Touchez la page du calendrier" : "Cliquez sur la page du calendrier"); }, 8000));
}

const horloge = new THREE.Clock();
let fpsN = 0, fpsT = 0; window.__fps = 0;
const tmp = new THREE.Vector3();
function image() {
  const brut = horloge.getDelta(), dt = Math.min(0.05, brut) * (window.__acc || 1), t = horloge.getElapsedTime();
  fpsN++; fpsT += brut; if (fpsT > 1) { window.__fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0; }
  souris.cx = lerp(souris.cx, souris.x, 1 - Math.exp(-1.5 * dt)); souris.cy = lerp(souris.cy, souris.y, 1 - Math.exp(-1.5 * dt));
  const vent = reduit ? 0.5 : rafale(t);
  neige.uniforms.temps.value = t; neige.uniforms.vent.value = 0.2 + vent * 0.6; finition.uniforms.temps.value = t % 10;
  LUEURS.forEach((q, i) => { q.material.opacity = 0.75 + 0.25 * Math.sin(t * (1.3 + i * 0.37) + i); });
  // Le décor vit un peu : la branche se balance, le grand sapin frémit, la lune dérive.
  BRANCHE.rotation.z = Math.sin(t * 0.8) * 0.012 * vent - 0.004; GRAND.rotation.z = Math.sin(t * 0.6 + 1) * 0.004 * vent; LUNE.position.x = monde(0.66, 0.19, -13).x + Math.sin(t * 0.05) * 0.4;

  if (etat.phase === "envol") {
    etat.envolT += dt; window.__envol = etat.envolT; const u = clamp(etat.envolT / DUREE_ENVOL), e = easeIO(u), uc = easeIO(clamp((etat.envolT - 0.5) / (DUREE_ENVOL - 0.3)));
    PAGE.position.copy(chemin.getPointAt(e));
    PAGE.rotation.set(Math.sin(etat.envolT * 2.1) * 0.7 * (1 - u), Math.sin(etat.envolT * 1.3) * 0.9 * (1 - u), Math.sin(etat.envolT * 2.9) * 0.5 * (1 - u));
    PAGE.scale.setScalar(lerp(1, 0.32, lisse((u - 0.55) / 0.45)));
    onduler(t, 1, u < 0.95);
    etat.pos.copy(cheminCam.getPointAt(uc)); etat.vise.lerp(u > 0.7 ? FENETRE_CIBLE() : PAGE.position, 1 - Math.exp(-2.2 * dt));
    if (u >= 1) { const k = clamp((etat.envolT - DUREE_ENVOL) / 1.2); LUEURS[1].material.color.set("#ffbf62").multiplyScalar(2.2 + 5 * k); LUEURS.lumiere.intensity = 4 + 16 * k; }
    if (etat.envolT > DUREE_ENVOL + 1.4 && !$("#fin").classList.contains("vu")) { $("#fin").classList.add("vu"); $("#rejouer").focus({ preventScroll: true }); }
  } else {
    onduler(t, 0.3 + vent * 0.8, false);
    PAD.rotation.set(Math.sin(t * 1.1) * 0.03 * vent, Math.sin(t * 0.6) * 0.16 * vent, Math.sin(t * 0.9 + 0.5) * 0.05 * vent);
    // Ouverture : on recule d'abord, puis la caméra s'avance dans le diorama (6 s) et entre dans la boucle.
    const b = cameraBoucle(t), ouv = etat.phase === "boucle" ? easeIO((t - etat.t0) / 6) : 0;
    etat.pos.copy(new THREE.Vector3(b.pos.x, 1.5, 19).lerp(b.pos, ouv)); etat.vise.copy(new THREE.Vector3(b.vise.x, 0.6, -2).lerp(b.vise, ouv));
  }
  // La ficelle relie la branche au trou de l'en-tête.
  tmp.set(0, -0.07, 0.03); PAD.localToWorld(tmp); const mil = ACCROCHE.clone().add(tmp).multiplyScalar(0.5), long = ACCROCHE.distanceTo(tmp);
  ficelle.position.copy(mil); ficelle.scale.set(1, long, 1); ficelle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ACCROCHE.clone().sub(tmp).normalize());
  PAD.position.x = monde(0.31, 0.47, Z_PAD).x + Math.sin(t * 0.8) * 0.02 * vent;

  camera.position.copy(etat.pos); camera.lookAt(etat.vise);
  // Les couches que la caméra s'apprête à traverser s'effacent.
  for (const f of FEUILLES) { const d = camera.position.z - f.userData.z, o = clamp((d - 0.25) / 1.1); (f.userData.mats || []).forEach((m) => { m.opacity = o; }); f.visible = o > 0.01; }
  // Le flou suit la page : elle reste nette, le reste respire autour.
  PAGE.getWorldPosition(tmp); tmp.project(camera); flou.uniforms.centre.value = lerp(flou.uniforms.centre.value, clamp(tmp.y * 0.5 + 0.5, 0.2, 0.8), 0.1);
  if (A.ctx && A.g) { const at = A.ctx.currentTime; A.g.vent.gain.setTargetAtTime(0.1 + vent * 0.4 + (etat.phase === "envol" ? 0.25 : 0), at, 0.3); A.filtreVent.frequency.setTargetAtTime(420 + vent * 700, at, 0.3); }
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
  neige.uniforms.echelle.value = innerHeight * renderer.getPixelRatio(); flou.uniforms.ratio.value = innerWidth / innerHeight;
});
camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
requestAnimationFrame(image);
