/* Le tracé du grand huit : une courbe, ses repères (avant, dessus, côté), sa vitesse et l'heure de chaque événement. */
import * as THREE from "three";
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, lisse = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const R_GLOBE = 14, R_ANNEAU = 17.6, R_VOIE = 19.4;
export const U_ANNEAU = V(0.62, 0, 0.78).normalize();
export const BOUCLE = { c: V(30, 20, -47), r: 10.5, d: V(0.87, 0, 0.5).normalize() }; BOUCLE.n = new THREE.Vector3().crossVectors(BOUCLE.d, V(0, 1, 0)).normalize();
export const ETOILE = V(-0.78, 0.60, -0.10).normalize();            // l'étoile où l'on plonge
export const PLANETE = V(-46, 13, -27);
const surAnneau = (deg, r = R_VOIE) => { const a = deg * Math.PI / 180; return U_ANNEAU.clone().multiplyScalar(Math.cos(a) * r).add(V(0, Math.sin(a) * r, 0)); };
const pts = [], marques = {}; const p = (v, nom) => { if (nom) marques[nom] = pts.length; pts.push(v); };
p(V(-56, 47, 80)); p(V(-57.5, 47, 68), "depart"); p(V(-59, 46.4, 57)); p(V(-60.5, 41, 46), "bascule"); p(V(-61, 26, 34)); p(V(-60.5, 11, 21)); p(V(-60, 5, 7), "roue"); p(V(-60, 6, -8)); p(V(-60.5, 13, -22), "planete"); p(V(-58, 18, -39)); p(V(-46, 17.5, -52)); p(V(-30, 11, -58.5)); p(V(-14, 8, -60), "marteau"); p(V(4, 7.5, -57.5));
for (let a = -115; a <= 295; a += 41) { const r = a * Math.PI / 180, b = BOUCLE; p(b.c.clone().addScaledVector(b.d, Math.cos(r) * b.r).add(V(0, Math.sin(r) * b.r, 0)).addScaledVector(b.n, lerp(-2.6, 2.6, (a + 115) / 410)), a === -115 ? "boucle" : a + 41 > 295 ? "finBoucle" : null); }
p(V(49, 12, -34)); p(V(58, 15.5, -20)); p(V(60.5, 16, -5), "loupe"); p(V(60, 12.5, 11)); p(V(58.5, 7, 27), "cle"); p(V(57, 5, 42)); p(V(51, 9.5, 53)); p(V(43, 16.2, 53.4)); p(V(37, 21.5, 46.5), "tremplin");
{ const A = V(37, 21.5, 46.5), B = surAnneau(80), h = 8.5; for (const t of [0.2, 0.4, 0.6, 0.8]) p(A.clone().lerp(B, t).add(V(0, 4 * h * t * (1 - t), 0))); p(B, "anneau"); }
for (const a of [95, 111, 127]) p(surAnneau(a)); p(surAnneau(141), "finAnneau"); p(V(-15.5, 4.5, -19.6)); p(V(-24, 0.5, -30)); p(V(-34, 4.5, -41)); p(V(-41, 16.5, -49)); p(V(-40, 29, -47.5)); p(V(-32, 35.5, -38.5)); p(V(-24.5, 32, -30), "chute"); p(V(-18.5, 22, -16.5)); p(ETOILE.clone().multiplyScalar(R_GLOBE + 0.6), "etoile");

const courbe = new THREE.CatmullRomCurve3(pts, false, "centripetal"); courbe.arcLengthDivisions = 4000;
export const PAS = 0.25, LONG = courbe.getLength(), N = Math.floor(LONG / PAS);
const P = [], T = [], U = [], C = [], VIT = [];
const longs = courbe.getLengths(4000);
export const S = {}; for (const k in marques) S[k] = longs[Math.round(marques[k] / (pts.length - 1) * 4000)];
for (let i = 0; i <= N; i++) P.push(courbe.getPointAt(i / N));
for (let k = 0; k < 170; k++) { let a = P[0].clone(); for (let i = 1; i < N; i++) { const c = P[i].clone(); P[i].multiplyScalar(2).add(a).add(P[i + 1]).multiplyScalar(0.25); a = c; } }   // la voie est lissée : aucun à-coup
for (let i = 0; i <= N; i++) T.push(P[Math.min(N, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize());
const ds = LONG / N;
for (let i = 0; i <= N; i++) { const a = Math.max(0, i - 4), b = Math.min(N, i + 4); C.push(T[b].clone().sub(T[a]).divideScalar((b - a) * ds)); }
// Vitesse : l'énergie de la descente, bornée ; un coup de pouce dans la dernière chute.
for (let i = 0; i <= N; i++) { const s = i * ds; let v = Math.sqrt(Math.max(30, 50 + 2 * 9.8 * 0.62 * (47 - P[i].y))); v = clamp(v, 8, 23); v = lerp(v, 15, lisse(S.anneau - 10, S.anneau, s) * (1 - lisse(S.finAnneau, S.finAnneau + 12, s))); v = lerp(3.2, v, lisse(S.depart, S.bascule + 6, s)); if (s > S.chute) v = lerp(v, 32, lisse(S.chute, S.etoile, s)); VIT.push(v); }
for (let k = 0; k < 40; k++) for (let i = 1; i < N; i++) VIT[i] = (VIT[i - 1] + VIT[i] * 2 + VIT[i + 1]) / 4;
// Le dessus : la pesanteur ressentie (virages inclinés, looping tête en bas) ; sur l'anneau, on roule à l'extérieur.
const yv = V(0, 1, 0);
{ const brut = []; for (let i = 0; i <= N; i++) { const s = i * ds, plein = lisse(S.boucle - 16, S.boucle - 2, s) * (1 - lisse(S.finBoucle + 2, S.finBoucle + 16, s)) + lisse(S.finAnneau + 6, S.finAnneau + 22, s) * (1 - lisse(S.chute - 6, S.chute + 6, s)), a = C[i].clone().multiplyScalar(VIT[i] * VIT[i]); a.y *= plein; a.multiplyScalar(lerp(0.75, 1.25, plein)); const u = yv.clone().multiplyScalar(11).add(a); const w = lisse(S.tremplin + 4, S.anneau - 14, s) * (1 - lisse(S.finAnneau + 2, S.finAnneau + 18, s)), dehors = P[i].clone().normalize().multiplyScalar(30); u.lerp(yv.clone().multiplyScalar(20), lisse(S.tremplin - 8, S.tremplin + 6, s) * (1 - lisse(S.anneau - 20, S.anneau - 6, s)) * 0.8).lerp(dehors, w); brut.push(u); }
  const larg = 34; for (let i = 0; i <= N; i++) { const u = V(0, 0, 0); for (let k = -larg; k <= larg; k++) u.addScaledVector(brut[clamp(i + k, 0, N)], 1 - Math.abs(k) / (larg + 1)); u.addScaledVector(T[i], -u.dot(T[i])).normalize(); U.push(u); } }
const A1 = V(0, 0, 0);
export function lire(s, o) { const x = clamp(s / ds, 0, N - 0.001), i = Math.floor(x), f = x - i; o.p.lerpVectors(P[i], P[i + 1], f); o.t.lerpVectors(T[i], T[i + 1], f).normalize(); o.u.lerpVectors(U[i], U[i + 1], f); o.u.addScaledVector(o.t, -o.u.dot(o.t)).normalize(); o.s.crossVectors(o.t, o.u).normalize(); o.v = lerp(VIT[i], VIT[i + 1], f); o.c = A1.lerpVectors(C[i], C[i + 1], f).dot(o.s); if (s > LONG) o.p.addScaledVector(o.t, s - LONG); if (s < 0) o.p.addScaledVector(o.t, s); return o; }
export const repere = () => ({ p: V(0, 0, 0), t: V(0, 0, 0), u: V(0, 0, 0), s: V(0, 0, 0), v: 0, c: 0 });
// Le temps s'étire dans les grands moments : la loupe, le saut, la dernière chute.
const ralenti = (s) => 1 - 0.55 * lisse(S.tremplin - 2, S.tremplin + 8, s) * (1 - lisse(S.anneau - 14, S.anneau - 2, s)) - 0.35 * lisse(S.loupe - 9, S.loupe - 3, s) * (1 - lisse(S.loupe + 1, S.loupe + 7, s)) - 0.30 * lisse(S.anneau - 2, S.anneau + 4, s) * (1 - lisse(S.finAnneau - 2, S.finAnneau + 6, s)) - 0.42 * lisse(S.chute - 10, S.chute, s) * (1 - lisse(S.chute + 4, S.etoile - 8, s));
const DT = 1 / 240, table = []; { let s = S.depart, t = 0; while (s < S.etoile && t < 90) { table.push(s); const i = Math.floor(s / ds), v = VIT[i]; s += v * ralenti(s) * DT; t += DT; } table.push(S.etoile); }
export const DUREE = (table.length - 1) * DT;
export const sA = (t) => { const x = clamp(t / DT, 0, table.length - 1.001), i = Math.floor(x); return lerp(table[i], table[i + 1], x - i); };
export const vA = (t) => (sA(t + 0.02) - sA(t - 0.02)) / 0.04;
export const quand = (s) => { let a = 0, b = table.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (table[m] < s) a = m; else b = m; } return a * DT; };
export const Q = {}; for (const k in S) Q[k] = quand(S[k]);
// Les tronçons où il y a des rails (le vide entre deux : les sauts).
export const TRONCONS = [[0, S.tremplin], [S.anneau - 5, S.chute]];

// Le jeu : trois voies côte à côte, sauf dans le looping et pendant les sauts.
export const VOIE = 2.6;
export const LARGES = [[S.bascule + 8, S.boucle - 14], [S.finBoucle + 8, S.tremplin - 4], [S.anneau + 2, S.chute - 6]];
export const ecart = (s) => { for (const [a, b] of LARGES) if (s > a && s < b) return VOIE * lisse(a, a + 9, s) * (1 - lisse(b - 9, b, s)); return 0; };
