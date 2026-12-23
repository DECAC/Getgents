/* Les bruitages, calés sur les événements. La musique, elle, est enregistrée (musique.js). Notes accordées en ré majeur, comme elle. */
export const A = { ctx: null, maitre: null, sortie: null, reverb: null, bruit: null, muet: false, nap: null, rail: null };
const hz = (m) => 440 * Math.pow(2, (m - 70) / 12), alea = Math.random;
export function preparer(ctx) {
  A.ctx = ctx; A.maitre = ctx.createGain(); A.maitre.gain.value = A.muet ? 0 : 1; const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.18; const fin = ctx.createGain(); fin.gain.value = 0.72; const doux = ctx.createWaveShaper(), cb = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2; cb[i] = Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.34 * Math.tanh((Math.abs(x) - 0.6) / 0.34)); } doux.curve = cb; const dem = ctx.createGain(); dem.gain.value = 0.5; A.sortie = ctx.createGain(); A.sortie.connect(lim); lim.connect(fin); fin.connect(dem); dem.connect(doux); doux.connect(A.maitre); A.maitre.connect(ctx.destination);
  const sr = ctx.sampleRate, n = sr * 3.6 | 0, b = ctx.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const w = (alea() * 2 - 1) * Math.pow(1 - i / n, 2.8); l += (w - l) * 0.45; d[i] = l; } } A.reverb = ctx.createConvolver(); A.reverb.buffer = b; const rg = ctx.createGain(); rg.gain.value = 0.55; A.reverb.connect(rg); rg.connect(A.sortie);
  A.bruit = ctx.createBuffer(1, sr * 3, sr); const d = A.bruit.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = alea() * 2 - 1; return A;
}
const env = (t, a, d, r, g, dest, rev = 0.3) => { const e = A.ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.setValueAtTime(g, t + Math.max(a, d)); e.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, d) + r); e.connect(dest || A.sortie); if (rev) { const q = A.ctx.createGain(); q.gain.value = rev; e.connect(q); q.connect(A.reverb); } return e; };
const osc = (type, f, t, fin, dest, det = 0) => { const o = A.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det; o.connect(dest); o.start(t); o.stop(fin); return o; };
const filtre = (type, f, q = 0.7) => { const b = A.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
export function souffle(t, { f = 1000, q = 1, g = 0.2, a = 0.01, d = 0.05, r = 0.1, type = "bandpass", vers, rev = 0.3 } = {}) { const s = A.ctx.createBufferSource(); s.buffer = A.bruit; s.loop = true; const fi = filtre(type, f, q); if (vers) { fi.frequency.setValueAtTime(f, t); fi.frequency.exponentialRampToValueAtTime(vers, t + a + d + r); } s.connect(fi); fi.connect(env(t, a, d, r, g, null, rev)); s.start(t, alea() * 2); s.stop(t + a + d + r + 0.1); }
export const I = {
  taiko(t, g = 0.5, f0 = 92) { const e = env(t, 0.003, 0.02, 0.55, g, null, 0.35), o = osc("sine", f0, t, t + 0.9, e); o.frequency.exponentialRampToValueAtTime(f0 * 0.48, t + 0.35); souffle(t, { f: 900, q: 0.6, g: g * 0.35, a: 0.001, d: 0.005, r: 0.07, type: "lowpass" }); },
  cymb(t, g = 0.12, d = 2.2) { souffle(t, { f: 6500, q: 0.4, g, a: 0.004, d: 0.02, r: d, type: "highpass", rev: 0.5 }); },
  montee(t, d, g = 0.16) { souffle(t, { f: 300, q: 0.8, g, a: d * 0.98, d: 0, r: 0.08, vers: 7000, rev: 0.4 }); const e = env(t, d * 0.97, 0, 0.1, g * 0.35), o = osc("sawtooth", 78, t, t + d + 0.2, e); o.frequency.exponentialRampToValueAtTime(622, t + d); },
  /* Une lame de métal frappée : les harmoniques d'un vrai glockenspiel, qui s'éteignent chacune à son rythme. */
  cloche(t, f, g = 0.06, d = 3.4) { for (const [r, a, q] of [[1, 1, 1], [2.756, 0.30, 0.34], [5.404, 0.12, 0.14]]) if (f * r < 15000) osc("sine", f * r, t, t + d * q + 0.2, env(t, 0.002, 0.004, d * q, g * a, null, 0.7)); souffle(t, { f: 5200, q: 1, g: g * 0.25, a: 0.001, d: 0.001, r: 0.012, rev: 0.2 }); },
  harpe(t, m, g = 0.05) { const e = env(t, 0.003, 0.01, 1.3, g, null, 0.6); osc("triangle", hz(m), t, t + 1.5, e); const e2 = env(t, 0.002, 0.005, 0.35, g * 0.5, null, 0.4); osc("sine", hz(m + 12), t, t + 0.6, e2); },
  metal(t, g = 0.5) { for (const [r, a] of [[1, 1], [2.76, 0.6], [5.4, 0.4], [8.93, 0.25], [1.51, 0.5]]) { const e = env(t, 0.001, 0.01, 1.8 / Math.sqrt(r), g * a * 0.22, null, 0.7); osc("sine", 196 * r, t, t + 2.4, e); } I.taiko(t, g, 70); souffle(t, { f: 3000, q: 0.5, g: g * 0.5, a: 0.001, d: 0.01, r: 0.12, type: "highpass" }); },
};
/* Les notes sont déposées dans une file et jouées juste avant leur heure : la machine n'en porte jamais des milliers à la fois. */
let file = []; export const vider = () => { file = []; }, avancer = (jusque) => { while (file.length && file[0][0] <= jusque) { const [t, f, a] = file.shift(); if (t > A.ctx.currentTime - 0.25) f(Math.max(t, A.ctx.currentTime), ...a); } };
const depose = (f) => (t, ...a) => file.push([t, f, a]), J = { souffle: depose(souffle) }; for (const k in I) J[k] = depose(I[k]);
/* Les bruits de la descente. Q : l'heure de chaque événement. */
export function partition(t0, Q, duree) {
  const T = (x) => t0 + x;
  for (let k = 0, x = 0.1; x < Q.bascule; k++) { J.souffle(T(x), { f: k % 2 ? 2300 : 1700, q: 7, g: 0.13, a: 0.001, d: 0.004, r: 0.035 }); x += Math.max(0.07, 0.30 - k * 0.007); }
  J.souffle(T(Q.bascule - 0.3), { f: 260, q: 0.7, g: 0.24, a: 0.3, d: 0.05, r: 0.9, vers: 2200 });
  for (const [k, g] of [["roue", 0.24], ["planete", 0.15], ["boucle", 0.22], ["cle", 0.18]]) J.souffle(T(Q[k] - 0.35), { f: 260, q: 0.8, g, a: 0.33, d: 0.02, r: 0.4, vers: 1800 });
  J.metal(T(Q.marteau + 0.28), 0.6); for (let k = 0; k < 10; k++) J.cloche(T(Q.loupe - 0.25 + k * 0.05), hz(75 + [0, 4, 7, 12, 16][k % 5] + 12 * (k > 4)), 0.022, 1.4);
  J.souffle(T(Q.tremplin), { f: 500, q: 0.5, g: 0.12, a: 1.5, d: Q.anneau - Q.tremplin - 2, r: 0.6, type: "bandpass" }); J.metal(T(Q.anneau), 0.34); J.souffle(T(Q.chute), { f: 300, q: 0.7, g: 0.22, a: duree - Q.chute, d: 0, r: 0.5, vers: 3600, rev: 0.4 }); J.taiko(T(duree), 0.6, 62);
  file.sort((a, b) => a[0] - b[0]);
}
/* Le roulement des rails, le vent et la plume suivent la vitesse. */
export function ambiance() {
  const c = A.ctx;
  const bo = (type, fr, q) => { const s = c.createBufferSource(); s.buffer = A.bruit; s.loop = true; const fi = filtre(type, fr, q), g = c.createGain(); g.gain.value = 0; s.connect(fi); fi.connect(g); g.connect(A.sortie); s.start(); return { fi, g }; }; A.rail = bo("lowpass", 180, 1.2); A.siffle = bo("bandpass", 2300, 5); A.vent = bo("bandpass", 700, 0.7); A.gratte = bo("bandpass", 3400, 1.5);
}
export { hz };
/* ── Les autres mondes ── */
/* Le bruit de l'écran : touches, notifications, ventilateur. */
export const touches = (t) => { for (let k = 0, x = 0; k < 3 + alea() * 6; k++) { souffle(t + x, { f: 1700 + alea() * 1500, q: 4, g: 0.05, a: 0.001, d: 0.004, r: 0.03, rev: 0.05 }); x += 0.07 + alea() * 0.13; } };
export const notification = (t, g = 0.05) => { I.cloche(t, 1175, g, 0.5); I.cloche(t + 0.09, 1568, g, 0.7); };
export const tic = (t, g = 0.1, h = 1) => souffle(t, { f: 2100 * h, q: 8, g, a: 0.001, d: 0.004, r: 0.035, rev: 0.15 });
export function verre(t) { for (let k = 0; k < 34; k++) I.cloche(t + Math.pow(alea(), 2) * 1.1, 1500 + alea() * 4200, 0.030, 0.5 + alea()); souffle(t, { f: 5200, q: 0.4, g: 0.42, a: 0.001, d: 0.03, r: 0.5, type: "highpass", rev: 0.6 }); I.taiko(t, 0.55, 78); }
export const saut = (t) => souffle(t, { f: 420, q: 1.1, g: 0.12, a: 0.03, d: 0.02, r: 0.22, vers: 1900, rev: 0.2 });
export const glisse = (t) => souffle(t, { f: 1500, q: 1.4, g: 0.08, a: 0.02, d: 0.01, r: 0.14, vers: 700, rev: 0.15 });
export const eclat = (t, n) => { const g = [75, 77, 79, 82, 84, 87, 89, 91]; I.cloche(t, hz(g[n % 8] + (n % 16 > 7 ? 12 : 0)), 0.045, 0.8); };
export const choc = (t) => { I.taiko(t, 0.7, 58); souffle(t, { f: 900, q: 0.6, g: 0.4, a: 0.001, d: 0.03, r: 0.25, type: "lowpass", rev: 0.2 }); for (let k = 0; k < 6; k++) I.cloche(t + k * 0.03, 900 + alea() * 2600, 0.03, 0.3); };
export const mot = (t) => { [63, 67, 70, 75, 79, 82].forEach((m, i) => I.cloche(t + i * 0.07, hz(m + 12), 0.05, 2.4)); };
export const fusee = (t, p = 0) => { souffle(t, { f: 700, q: 0.5, g: 0.10, a: 0.002, d: 0.03, r: 0.9, type: "lowpass", rev: 0.9 }); I.taiko(t, 0.14, 52 + p * 20); for (let k = 0; k < 9; k++) souffle(t + 0.35 + alea() * 0.9, { f: 4200 + alea() * 3000, q: 3, g: 0.018, a: 0.001, d: 0.003, r: 0.03, rev: 0.5 }); };
export function fete(t) { I.cymb(t, 0.10, 4); I.taiko(t, 0.6, 60); for (let k = 0; k < 18; k++) I.cloche(t + k * 0.07, hz(75 + [0, 4, 7, 12, 16, 19][k % 6] + 12 * (k > 11)), 0.022, 2.0); }
/* La matière sous les doigts : chaque substance a sa voix. */
export const petrir = (t, i, v) => { const n = [75, 79, 82, 84, 87, 91, 94]; if (i === 0) I.cloche(t, hz(n[Math.floor(alea() * 7)] - 12), 0.03 * v, 1.6); else if (i === 1) I.cloche(t, hz(n[Math.floor(alea() * 7)] + 12), 0.026 * v, 0.5); else if (i === 2) I.harpe(t, n[Math.floor(alea() * 7)] - 24, 0.06 * v); else if (i === 3) souffle(t, { f: 2600 + alea() * 1500, q: 2, g: 0.07 * v, a: 0.002, d: 0.01, r: 0.08 }); else souffle(t, { f: 1500, q: 0.7, g: 0.06 * v, a: 0.02, d: 0.03, r: 0.12 }); };
export const muer = (t, i) => { for (let k = 0; k < 9; k++) I.cloche(t + k * 0.05, hz([51, 58, 63, 67, 70, 75, 79, 82, 87][k] + (i === 1 ? 24 : 12)), 0.035, 2); souffle(t, { f: 300, q: 0.7, g: 0.16, a: 0.25, d: 0.05, r: 0.5, vers: 4200, rev: 0.6 }); };
