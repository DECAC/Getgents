/* Son : le moteur A (nappe en mi♭, scintillement, vent, clochettes), joué par le navigateur. Repris de l'essai 3D. */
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

export { A, vers, demarrerSon, doser, cloche, bref, sonEnvol };
