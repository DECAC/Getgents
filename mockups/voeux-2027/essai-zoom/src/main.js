/* Vœux 2027 — essai : du planétaire (temps 5) à la carte (temps 6) en UN SEUL ZOOM, sans aucune image.
 * Chaque pixel est calculé par une formule (WebGL 2). L'échelle va de 1 à 5 600, autour d'un point fixe :
 * l'étoile visée, au cœur de la constellation de la Plume. Le cabochon de l'étoile est une fenêtre sur la carte. */
import { A, vers, demarrerSon, doser, cloche, bref } from "../../essai-diorama/src/son.js";
import COMMUN from "./commun.glsl"; import PLANETAIRE from "./planetaire.glsl"; import CARTE from "./carte.glsl";
const $ = (s) => document.querySelector(s), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, doux = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const tactile = matchMedia("(pointer: coarse)").matches, reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
const cv = $("#toile"), gl = cv.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
const S0 = 1.2, S_FIN = 5600, LNF = Math.log(S_FIN / S0), DUREE = reduit ? 2 : 17, GC = [0.118, -0.126], TAU = Math.PI * 2;

/* ── Programmes, compilés sans bloquer la page ── */
function programme(frag) {
  const p = gl.createProgram(), v = gl.createShader(gl.VERTEX_SHADER), f = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(v, "#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }"); gl.shaderSource(f, COMMUN + frag);
  gl.compileShader(v); gl.compileShader(f); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  return { p, f, u: {}, pret: false };
}
let PA, PB, ext = null;
function verifier(P) {
  if (P.pret) return true; if (ext && !gl.getProgramParameter(P.p, ext.COMPLETION_STATUS_KHR)) return false;
  if (!gl.getProgramParameter(P.p, gl.LINK_STATUS)) { const m = gl.getShaderInfoLog(P.f) || gl.getProgramInfoLog(P.p); console.error(m); erreur("La carte graphique n'a pas accepté le programme de dessin."); throw new Error(m); }
  const n = gl.getProgramParameter(P.p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const nom = gl.getActiveUniform(P.p, i).name; P.u[nom.replace("[0]", "")] = gl.getUniformLocation(P.p, nom); }
  return (P.pret = true);
}
function erreur(t) { $("#etat").textContent = t; }

/* ── Le mécanisme : deux trains de roues qui engrènent vraiment (même module, rapports et phases calculés) ── */
const MOD = 0.0112;
const ROUES = [ // x, y, dents, rayons ; « mene » : la roue qui l'entraîne, « ang » : la direction du contact
  { x: 0.02, y: 0.02, n: 84, ns: 8, ombre: 1.6, loin: 0.62, v: 0.05 },
  { x: -0.98, y: 0.12, n: 50, ns: 6, ombre: 1.1, loin: 0.0, v: -0.13 },
  { mene: 1, ang: 1.02, n: 22, ns: 5, ombre: 0.8, loin: 0 }, { mene: 1, ang: -1.45, n: 30, ns: 5, ombre: 0.8, loin: 0 }, { mene: 2, ang: 0.10, n: 34, ns: 6, ombre: 0.7, loin: 0.18 },
  { x: 1.04, y: -0.20, n: 44, ns: 6, ombre: 1.1, loin: 0, v: 0.15 }, { mene: 5, ang: 1.75, n: 24, ns: 5, ombre: 0.8, loin: 0 }, { mene: 5, ang: -2.25, n: 20, ns: 5, ombre: 0.8, loin: 0 },
];
for (const r of ROUES) { r.r = r.n * MOD / 2 * 1.0; if (r.mene !== undefined) { const m = ROUES[r.mene], d = m.r + r.r; r.x = m.x + Math.cos(r.ang) * d; r.y = m.y + Math.sin(r.ang) * d; } }
function roues(t) {
  const g = [], k = []; ROUES.forEach((r) => { if (r.mene === undefined) r.th = t * r.v; else { const m = ROUES[r.mene], q = m.n / r.n; r.th = -m.th * q + r.ang * (1 + q) + Math.PI + Math.PI / r.n; } g.push(r.x, r.y, r.n, r.th % TAU); k.push(r.r, r.ns, r.ombre, r.loin); });
  return [new Float32Array(g), new Float32Array(k)];
}
const ORBITES = [[0.62, 0.42, 0.9, 0.060, 1244.5], [0.88, 0.30, 3.7, 0.082, 1046.5], [1.17, 0.21, 5.6, 0.108, 932.33], [1.5, 0.15, 2.6, 0.076, 783.99], [1.5, 0.15, 5.35, 0.056, 622.25]];
function planetes(t) { const o = []; for (const [r, w, p, s] of ORBITES) { const a = p + t * w, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.30, c = Math.cos(-0.17), n = Math.sin(-0.17); const d = -Math.sin(a); o.push(x * c + y * n, -x * n + y * c, s * (1 + 0.14 * d), d); } return new Float32Array(o); }
/* Constellations gravées : la Plume d'abord (13 traits), puis des voisines. Coordonnées centrées sur l'étoile visée. */
const PL = [[0, 0], [0.022, 0.034], [0.043, 0.070], [0.060, 0.108], [0.072, 0.148], [0.018, 0.074], [0.026, 0.118], [0.044, 0.150], [0.072, 0.066], [0.093, 0.098], [0.100, 0.134]];
const TR = [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 6], [6, 7], [7, 4], [1, 8], [8, 9], [9, 10], [10, 4], [2, 9]];
const VO = [[[-0.10, -0.02], [-0.135, -0.07], [-0.10, -0.115], [-0.045, -0.10], [-0.03, -0.055]], [[0.20, 0.02], [0.245, 0.055], [0.29, 0.03], [0.31, -0.03], [0.265, -0.06]], [[0.10, -0.33], [0.14, -0.29], [0.19, -0.30], [0.225, -0.345], [0.29, -0.33]], [[-0.10, -0.29], [-0.06, -0.24], [0.0, -0.25]]];
const SEG = new Float32Array(120).fill(9), ET = new Float32Array(56);
{ let i = 0; for (const [a, b] of TR) SEG.set([...PL[a], ...PL[b]], 4 * i++); for (const v of VO) for (let k = 1; k < v.length && i < 30; k++) SEG.set([...v[k - 1], ...v[k]], 4 * i++); let j = 0; PL.slice(1).forEach((p, k) => ET.set([...p, [0.0062, 0.0078, 0.0056, 0.0070, 0.0048, 0.0060, 0.0046, 0.0050, 0.0066, 0.0050][k], 0], 4 * j++)); for (const v of VO) if (j < 14) ET.set([...v[1], 0.0066, 0], 4 * j++); }

/* ── Le voyage : vitesse presque constante, qui respire à la constellation et à l'étoile ── */
const N = 600, COURBE = [0]; { const creux = (x, c, l, p) => 1 - p * Math.exp(-(((x - c) / l) ** 2)); let z = 0, s = [0]; while (z < 1 && s.length < 20000) { const v = (0.10 + 0.90 * doux(z / 0.10)) * (0.07 + 0.93 * doux((1 - z) / 0.16)) * creux(z, 0.215, 0.05, 0.45) * creux(z, 0.555, 0.055, 0.62); z += v * 0.0004; s.push(z); } for (let i = 1; i <= N; i++) COURBE[i] = clamp(s[Math.round(i / N * (s.length - 1))]); COURBE[N] = 1; }
const trajet = (u) => { const x = clamp(u) * N, i = Math.min(N - 1, Math.floor(x)); return lerp(COURBE[i], COURBE[i + 1], x - i); };

const E = { phase: "attente", t0: 0, z: 0, zv: 0, tb: 0, sens: 1, ang: 0.0 };
const maintenant = () => performance.now() / 1000;
let W = 0, H = 0, ech = tactile ? 1 : Math.min(1.5, devicePixelRatio || 1), base = 1;
function taille() { W = innerWidth; H = innerHeight; cv.width = Math.max(2, Math.round(W * ech)); cv.height = Math.max(2, Math.round(H * ech)); base = clamp(W / H / 1.25, 0.56, 1); }

/* La plume : elle balaie la feuille de haut en bas en griffonnant ; le front de la carte avance avec elle (mêmes constantes que carte.glsl). */
const AY = 0.40, OM = 0.80, VF = 0.050;
function plume(tb) { const y = AY * Math.sin(OM * tb), a = doux(tb / 1.2), g = Math.sin(tb * 9.1) * 0.030 + Math.sin(tb * 5.7 + 1) * 0.020 - 0.012; return { x: a * g, y: y + a * Math.sin(tb * 12.3) * 0.006, pan: VF * tb, incl: 0.62 + a * (Math.sin(tb * 9.1 - 0.6) * 0.022 + Math.cos(OM * tb) * 0.045) - 0.0 }; }

function dessiner(t) {
  const s = S0 * Math.exp(E.z * LNF), sB = Math.pow(s / S_FIN, 0.45), rp = 0.0014 * s * base; gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND);
  const pose = (P, S) => { gl.useProgram(P.p); gl.uniform2f(P.u.uR, cv.width, cv.height); gl.uniform1f(P.u.uS, S); gl.uniform1f(P.u.uT, t % 3600); gl.uniform1f(P.u.uBase, base); };
  if (rp > 0.01) { pose(PB, sB); const p = plume(E.tb); gl.uniform1f(PB.u.uTb, E.tb); gl.uniform2f(PB.u.uPlume, p.x, p.y); gl.uniform1f(PB.u.uPan, p.pan); gl.uniform1f(PB.u.uIncl, p.incl); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  if (rp < Math.hypot(W / H, 1) * 1.02) {
    if (rp > 0.01) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    pose(PA, s); const k = Math.pow(s / S0, -1.55); gl.uniform2f(PA.u.uOff, GC[0] * k, (GC[1] + 0.03) * k); gl.uniform1f(PA.u.uAng, E.ang); const [g, q] = roues(t); gl.uniform4fv(PA.u.uG, g); gl.uniform4fv(PA.u.uGp, q); gl.uniform4fv(PA.u.uP, planetes(t)); gl.uniform4fv(PA.u.uC, SEG); gl.uniform4fv(PA.u.uF, ET); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/* ── Son : le tic des rouages ralentit et devient le grattement de la plume ; un glissando sans fin porte le zoom ── */
const Z = { osc: null, g: null, p: 0 };
function sonZoom() { if (!A.ctx || Z.osc) return; Z.g = A.ctx.createGain(); Z.g.gain.value = 0; Z.g.connect(A.sortie); Z.g.connect(A.reverb); Z.osc = Array.from({ length: 14 }, () => { const o = A.ctx.createOscillator(), g = A.ctx.createGain(); g.gain.value = 0; o.connect(g); g.connect(Z.g); o.start(); return { o, g }; });
  const s = A.ctx.createBufferSource(); s.buffer = A.bruit; s.loop = true; Z.f = A.ctx.createBiquadFilter(); Z.f.type = "bandpass"; Z.f.Q.value = 0.9; Z.v = A.ctx.createGain(); Z.v.gain.value = 0; s.connect(Z.f); Z.f.connect(Z.v); Z.v.connect(A.sortie); Z.v.connect(A.reverb); s.start();
  const s2 = A.ctx.createBufferSource(); s2.buffer = A.bruit; s2.loop = true; const f2 = A.ctx.createBiquadFilter(); f2.type = "bandpass"; f2.frequency.value = 3400; f2.Q.value = 1.6; Z.gr = A.ctx.createGain(); Z.gr.gain.value = 0; s2.connect(f2); f2.connect(Z.gr); Z.gr.connect(A.sortie); s2.start(); Z.f2 = f2; }
let tic = 0, haut = false, derniers = {}, zAv = 0;
const REPERES = [[0.215, [622.25, 783.99, 932.33, 1244.5, 1568]], [0.555, [466.16, 622.25, 932.33, 1244.5]], [0.80, [311.13, 466.16, 622.25, 783.99]]];
function sonner(t, dt) {
  if (!A.ctx || !A.g) return; sonZoom(); const at = A.ctx.currentTime, v = Math.abs(E.zv);
  Z.p += E.zv * dt * 7; const force = clamp(v / 0.075); Z.osc.forEach((x, i) => { const oct = (((i / 2 + Z.p) % 7) + 7) % 7; x.o.frequency.setTargetAtTime(38.9 * Math.pow(2, oct) * (i % 2 ? 1.4983 : 1), at, 0.01); x.g.gain.setTargetAtTime(Math.exp(-(((oct - 2.8) / 1.35) ** 2)) * 0.05, at, 0.02); });
  Z.g.gain.setTargetAtTime(force * 0.55, at, 0.25); Z.v.gain.setTargetAtTime(force * 0.055, at, 0.3); Z.f.frequency.setTargetAtTime(350 + 1500 * E.z + 500 * force, at, 0.2);
  const m = 1 - clamp(E.z / 0.5); tic -= dt; if (tic <= 0 && m > 0.02) { bref(at, { f: (haut ? 3600 : 2700) * lerp(0.35, 1, m), q: 9, g: 0.075 * m, d: 0.025 + 0.05 * (1 - m) }); haut = !haut; tic = lerp(1.5, 0.42, m); }
  if (E.z < 0.02) { const p = planetes(t); ORBITES.forEach((o, i) => { const d = p[i * 4 + 3] > 0.985; if (d && !derniers[i]) cloche(at, o[4], 0.045); derniers[i] = d; }); }
  for (const [z, notes] of REPERES) if ((zAv - z) * (E.z - z) < 0) notes.forEach((hz, k) => cloche(at + k * 0.09, hz, 0.05)); zAv = E.z;
  const a = plume(E.tb), b = plume(E.tb + 0.02), vit = Math.hypot(b.x - a.x + 0.4 * (b.y - a.y), b.y - a.y) / 0.02; Z.gr.gain.setTargetAtTime(E.phase === "carte" ? clamp(vit * 0.11, 0, 0.055) * doux(E.tb) : 0, at, 0.03); Z.f2.frequency.setTargetAtTime(2600 + 2600 * clamp(vit), at, 0.03);
}

/* ── Déroulé ── */
function legende(t, sombre) { const l = $("#legende"); if (!t) { l.classList.remove("vu"); return; } l.textContent = t; l.classList.toggle("sombre", !!sombre); requestAnimationFrame(() => l.classList.add("vu")); }
function indice(t) { const i = $("#indice"); i.classList.toggle("vu", !!t); if (t) i.textContent = t; }
let voulu = null; function ambiance(d, s) { voulu = d; if (A.ctx && A.g && A.filtre) doser(d, s); }   // demandé avant que le son soit prêt : appliqué dès qu'il l'est
let minut = []; const plusTard = (f, s) => minut.push(setTimeout(f, s * 1000)), oublier = () => { minut.forEach(clearTimeout); minut = []; };
function boucleMecanisme() { oublier(); E.phase = "mecanisme"; E.t0 = maintenant(); E.z = 0; E.zv = 0; E.tb = 0; $("#suite").classList.remove("vu"); cv.style.cursor = "default"; plusTard(() => legende("Comprendre comment ça marche, pour ne pas le subir."), 0.8); plusTard(() => indice(tactile ? "Touchez l'étoile du globe" : "Cliquez sur l'étoile du globe"), 5); ambiance({ nappe: 0.48, filtre: 1300, scint: 0.6, cloches: 0.4, densite: 1.3 }, 3); }
function plonger(sens) { oublier(); E.sens = sens; if (sens < 0) E.ang = 0; E.phase = "zoom"; E.t0 = maintenant(); E.u0 = sens > 0 ? 0 : 1; legende(""); indice(""); $("#suite").classList.remove("vu"); cv.style.cursor = "default"; ambiance(sens > 0 ? { nappe: 0.6, filtre: 1700, scint: 0.95, cloches: 0.25, densite: 1.6 } : { nappe: 0.55, filtre: 1300, scint: 0.8, cloches: 0.3, densite: 1.4 }, 5); }
function boucleCarte() { E.phase = "carte"; E.z = 1; E.zv = 0; E.tb = E.tb || 0; legende("Que ceux qui créent créent librement.", true); plusTard(() => $("#suite").classList.add("vu"), 5); ambiance({ nappe: 0.66, filtre: 1050, scint: 0.35, cloches: 0.55, densite: 1.5 }, 4); }

/* Résolution qui s'adapte : si l'image ralentit, on calcule un peu moins de pixels. */
let avant = maintenant(), acc = 0, nb = 0; window.__e = E;
function image() {
  const t = maintenant(), brut = t - avant, dt = Math.min(0.05, brut); avant = t;
  if (!verifier(PA) | !verifier(PB)) { requestAnimationFrame(image); return; }
  if (E.phase === "attente") { const b = $("#commencer"); if (b.disabled) { b.disabled = false; b.textContent = "Commencer"; erreur(""); } }
  if (!E.fige && document.visibilityState === "visible" && brut < 1) { acc += brut; nb++; if (acc > 1.2) { const i = nb / acc; E.ips = Math.round(i); if (i < 40 && ech > 0.5) { ech = Math.max(0.5, ech * (i < 20 ? 0.7 : 0.84)); taille(); } acc = 0; nb = 0; } }
  if (E.phase === "mecanisme" || E.phase === "attente") E.ang = 0.10 * Math.sin(t * 0.21);
  if (E.phase === "zoom") {
    const u = clamp((t - E.t0) / DUREE), z = E.sens > 0 ? trajet(u) : 1 - trajet(u); E.zv = (z - E.z) / Math.max(dt, 1e-3); E.z = z; E.ang *= Math.exp(-dt * 5); if (Math.abs(E.ang) < 2e-4 || E.z > 0.10) E.ang = 0;
    if (u >= 1) { if (E.sens > 0) boucleCarte(); else boucleMecanisme(); }
  }
  if (E.phase === "carte") E.tb += dt;
  if (!E.fige) sonner(t, dt); dessiner(E.fige ? E.tf || 0 : t); requestAnimationFrame(image);
}
const etoileEcran = () => { const u = H / 2 * base * S0; return [W / 2 - GC[0] * u, H / 2 + (GC[1] + 0.03) * u]; };
const surEtoile = (x, y) => { const [a, b] = etoileEcran(); return Math.hypot(x - a, y - b) < Math.max(48, H * 0.2 * base); };
cv.addEventListener("click", (ev) => { if (E.phase === "mecanisme" && (tactile || surEtoile(ev.clientX, ev.clientY))) plonger(1); });
cv.addEventListener("pointermove", (ev) => { if (E.phase === "mecanisme") cv.style.cursor = surEtoile(ev.clientX, ev.clientY) ? "pointer" : "default"; });
addEventListener("keydown", (ev) => { if ((ev.key === "Enter" || ev.key === " ") && E.phase === "mecanisme" && ev.target === document.body) { ev.preventDefault(); plonger(1); } });
$("#commencer").addEventListener("click", async (ev) => { ev.currentTarget.blur(); demarrerSon().then(() => { if (voulu && A.g) doser(voulu, 2); }).catch(() => {}); $("#entree").classList.add("parti"); boucleMecanisme(); });
$("#remonter").addEventListener("click", (ev) => { ev.currentTarget.blur(); plonger(-1); });
$("#son").addEventListener("click", () => { A.muet = !A.muet; const b = $("#son"); b.textContent = A.muet ? "🔇" : "🔊"; b.setAttribute("aria-label", A.muet ? "Remettre le son" : "Couper le son"); if (A.maitre) vers(A.maitre.gain, A.muet ? 0 : 1, A.ctx.currentTime, 0.2); });
document.addEventListener("visibilitychange", () => { if (A.ctx) document.hidden ? A.ctx.suspend() : A.ctx.resume(); });
addEventListener("resize", taille);
if (!gl) erreur("Ce navigateur ne sait pas afficher cet essai (WebGL 2 est nécessaire)."); else { ext = gl.getExtension("KHR_parallel_shader_compile"); taille(); PA = programme(PLANETAIRE); PB = programme(CARTE); cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); erreur("L'affichage s'est interrompu. Rechargez la page."); $("#entree").classList.remove("parti"); }); requestAnimationFrame(image); }
