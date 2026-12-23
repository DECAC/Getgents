/* La musique : quatre morceaux enregistrés, fondus l'un dans l'autre, calés sur l'heure de la scène. */
import { A } from "./son.js";
const PISTES = { fil: { boucle: [6, 37.5815], g: 0.62 }, hiver: { boucle: [1, 48.1408], g: 0.66 }, descente: { g: 0.95 }, carte: { g: 0.80 } };
const sons = {}, cours = {}; let bus = null, joue = null, recale = 0;
export async function charger() {
  const c = A.ctx, d = window.__MUSIQUE || {}; bus = c.createGain(); bus.gain.value = 0.85; const lim = c.createDynamicsCompressor(); lim.threshold.value = -4; lim.ratio.value = 8; lim.attack.value = 0.004; lim.release.value = 0.2; bus.connect(lim); lim.connect(A.maitre);
  for (const n of ["fil", "hiver", "descente", "carte"]) { if (!d[n]) continue; try { const b = Uint8Array.from(atob(d[n]), (x) => x.charCodeAt(0)); sons[n] = await c.decodeAudioData(b.buffer); d[n] = null; } catch (e) { /* un morceau illisible ne bloque pas l'aventure */ } }
}
const couper = (n, f) => { const p = cours[n]; if (!p) return; delete cours[n]; const t = A.ctx.currentTime; p.e.gain.cancelScheduledValues(t); p.e.gain.setTargetAtTime(0, t, f / 3); p.s.stop(t + f * 2 + 0.1); };
/* Demandée à chaque image : ne fait quelque chose que si la scène change, ou si l'image et le son se sont décalés. */
export function musique(n, { heure = null, force = 1, fondu = 1.2, doux = 20000 } = {}) {
  if (!bus) return; const t = A.ctx.currentTime;
  for (const k in cours) if (k !== n) couper(k, fondu); joue = n; if (!n || !sons[n]) return; const P = PISTES[n], b = sons[n]; let p = cours[n];
  if (p && heure !== null && t > recale && Math.abs(t - p.t0 - heure) > 0.12 && heure < b.duration) { couper(n, 0.12); p = null; recale = t + 0.6; }
  if (!p) { if (heure !== null && (heure < 0 || heure > b.duration - 0.2)) return; const s = A.ctx.createBufferSource(), e = A.ctx.createGain(), fi = A.ctx.createBiquadFilter(); fi.type = "lowpass"; fi.frequency.value = doux; s.buffer = b; if (P.boucle) { s.loop = true; s.loopStart = P.boucle[0]; s.loopEnd = P.boucle[1]; } s.connect(fi); fi.connect(e); e.connect(bus); const o = heure || 0; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(P.g * force, t + (heure === null ? fondu : 0.06)); s.start(t, o); p = cours[n] = { s, e, fi, t0: t - o, force, doux, libre: t + (heure === null ? fondu : 0.06) }; }
  if (t > p.libre && (p.force !== force || p.doux !== doux)) { p.force = force; p.doux = doux; p.e.gain.setTargetAtTime(P.g * force, t, 0.7); p.fi.frequency.setTargetAtTime(doux, t, 0.5); }
}
export const etatMusique = () => ({ joue, prets: Object.keys(sons), cours: Object.fromEntries(Object.entries(cours).map(([k, p]) => [k, +(A.ctx.currentTime - p.t0).toFixed(2)])) });
