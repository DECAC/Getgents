/**
 * Semur-Montbard — bandeau « route et carburant ». Module PUR : il interprète
 * des réponses déjà lues (Open-Meteo, flux officiel des prix des carburants),
 * la lecture réseau vit dans lib/server/covoit/infosRoute.ts.
 *
 * La météo n'est PAS l'état de la route : c'est une alerte DÉDUITE de la
 * prévision (température, précipitations, codes de temps). Le texte le dit
 * (« d'après la météo »).
 */
import type { Carburant } from "./regles";

/** Semur-en-Auxois et Montbard : le trajet tient entre les deux points. */
export const POINTS_METEO = [
  { nom: "Semur", lat: 47.491, lon: 4.334 },
  { nom: "Montbard", lat: 47.623, lon: 4.338 },
];

export interface HeureMeteo {
  heure: string; // AAAA-MM-JJTHH:MM, heure locale
  temperature: number;
  precipitation: number;
  code: number;
}

export interface AlerteRoute {
  niveau: "alerte" | "rien";
  texte: string;
}

const NEIGE = new Set([71, 73, 75, 77, 85, 86]);
const PLUIE_VERGLACANTE = new Set([56, 57, 66, 67]);
const BROUILLARD = new Set([45, 48]);

/**
 * Le matin du jour visé (6 h – 9 h), sur les deux points : le pire des deux.
 * Verglas possible = au plus 1 °C, et de l'humidité au sol (précipitations
 * dans les 12 h qui précèdent) ou une pluie verglaçante prévue.
 */
export function alerteMatin(jour: string, heures: HeureMeteo[]): AlerteRoute | null {
  const matin = heures.filter((h) => h.heure.startsWith(jour) && +h.heure.slice(11, 13) >= 6 && +h.heure.slice(11, 13) <= 9);
  if (!matin.length) return null;
  const debut = `${jour}T06:00`;
  const veille = heures.filter((h) => h.heure < debut && h.heure >= decaler(debut, -12));
  const tMin = Math.min(...matin.map((h) => h.temperature));
  const humide = veille.concat(matin).some((h) => h.precipitation > 0.1);
  const t = `${Math.round(tMin) === 0 ? 0 : Math.round(tMin)} °C`.replace("-", "−");
  const raisons: string[] = [];
  if (matin.some((h) => PLUIE_VERGLACANTE.has(h.code))) raisons.push("pluie verglaçante");
  else if (matin.some((h) => NEIGE.has(h.code))) raisons.push("neige");
  else if (tMin <= 1 && humide) raisons.push("verglas possible");
  if (matin.some((h) => BROUILLARD.has(h.code))) raisons.push("brouillard");
  if (!raisons.length) return { niveau: "rien", texte: `Matin : ${t}, pas d'alerte d'après la météo.` };
  const r = raisons.join(" et ");
  return { niveau: "alerte", texte: `Matin : ${t}, ${r} entre Semur et Montbard. Prévoyez de la marge.` };
}

function decaler(iso: string, heures: number): string {
  const d = new Date(iso + ":00Z");
  d.setUTCHours(d.getUTCHours() + heures);
  return d.toISOString().slice(0, 16);
}

/** Réponse Open-Meteo (`hourly`) → heures. Une forme inattendue donne une liste vide. */
export function lireOpenMeteo(brut: unknown): HeureMeteo[] {
  const h = (brut as { hourly?: Record<string, unknown[]> } | null)?.hourly;
  if (!h || !Array.isArray(h.time)) return [];
  return h.time.map((heure, i) => ({
    heure: String(heure),
    temperature: Number(h.temperature_2m?.[i]),
    precipitation: Number(h.precipitation?.[i] ?? 0),
    code: Number(h.weather_code?.[i] ?? 0),
  })).filter((x) => Number.isFinite(x.temperature));
}

/** Les stations du trajet (relevé de l'éditeur, 03/12), dans l'ordre de la route. */
export const STATIONS = [
  { id: "inter-semur", nom: "Intermarché · Semur", cp: "21140", motsAdresse: ["mazillier"] },
  { id: "avia-semur", nom: "Avia Xpress (Super U) · Semur, 24 h/24", cp: "21140", motsAdresse: ["pompidou"] },
  { id: "total-semur", nom: "TotalEnergies · Semur, route de Dijon", cp: "21140", motsAdresse: ["dijon"] },
  { id: "total-crepand", nom: "TotalEnergies · Crépand", cp: "21500", motsAdresse: ["semur"] },
  { id: "inter-montbard", nom: "Intermarché · Montbard", cp: "21500", motsAdresse: ["cote"] },
] as const;

/** Nom court, pour la ligne « le moins cher » du bandeau (qui doit tenir sur une ligne de téléphone). */
export const NOM_COURT: Record<string, string> = {
  "inter-semur": "Intermarché Semur",
  "avia-semur": "Avia Semur",
  "total-semur": "Total Semur",
  "total-crepand": "Total Crépand",
  "inter-montbard": "Intermarché Montbard",
};

export const CHAMP_PRIX: Record<Exclude<Carburant, "electrique">, string> = { gazole: "gazole", e10: "e10", sp98: "sp98" };
export const NOM_CARBURANT: Record<Carburant, string> = { gazole: "Gazole", e10: "SP95-E10", sp98: "SP98", electrique: "Électrique" };

export interface PrixStation {
  id: string;
  nom: string;
  /** Une des 5 stations choisies par l'éditeur (nom soigné), ou une autre du flux. */
  connue: boolean;
  /** Prix au litre par carburant ; absent = non vendu ou non déclaré. */
  prix: Partial<Record<Exclude<Carburant, "electrique">, number>>;
  /** Date du relevé le plus récent (ISO), si le flux la donne. */
  maj: string | null;
}

const sansAccents = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** « 1.679 », « 1,679 » ou 1.679 ; prix au litre plausible, sinon undefined. */
export function lirePrix(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim().replace(",", ".")) : NaN;
  return Number.isFinite(n) && n > 0.5 && n < 5 ? n : undefined;
}

const enTitre = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/**
 * Enregistrements du flux officiel (jeu « prix-des-carburants-en-france-flux-
 * instantane-v2 », déjà filtré sur 21140 et 21500) → stations avec prix.
 * TOUTES les stations du flux sont gardées : le rapprochement avec les 5
 * stations de l'éditeur (code postal + mot de l'adresse) ne sert plus qu'à
 * leur donner un nom soigné. Avant, une station mal rapprochée disparaissait
 * sans bruit (« — » à l'écran, 03/12). Prix lus avec point OU virgule.
 */
export function rapprocherStations(enregistrements: unknown[]): PrixStation[] {
  const pris = new Set<string>();
  const sortie: PrixStation[] = [];
  enregistrements.forEach((e, i) => {
    const x = e as Record<string, unknown>;
    const cp = String(x.cp ?? "");
    const adresseBrute = String(x.adresse ?? "").trim();
    const adresse = sansAccents(adresseBrute);
    const prix: PrixStation["prix"] = {};
    let maj: string | null = null;
    for (const [c, champ] of Object.entries(CHAMP_PRIX) as [keyof PrixStation["prix"], string][]) {
      const p = lirePrix(x[`${champ}_prix`]);
      if (p !== undefined) prix[c] = p;
      const m = x[`${champ}_maj`];
      if (typeof m === "string" && (!maj || m > maj)) maj = m;
    }
    if (!Object.keys(prix).length) return;
    const connue = STATIONS.find((s) => !pris.has(s.id) && s.cp === cp && s.motsAdresse.some((m) => adresse.includes(m)));
    if (connue) pris.add(connue.id);
    const ville = enTitre(String(x.ville ?? "").trim());
    sortie.push({
      id: connue?.id ?? String(x.id ?? `station-${cp}-${i}`),
      nom: connue?.nom ?? ([enTitre(adresseBrute), ville].filter(Boolean).join(" · ") || `Station ${cp}`),
      connue: !!connue,
      prix,
      maj,
    });
  });
  // Les 5 stations du trajet d'abord, dans leur ordre ; les autres ensuite.
  const rang = (p: PrixStation) => (p.connue ? STATIONS.findIndex((s) => s.id === p.id) : STATIONS.length);
  return sortie.sort((a, b) => rang(a) - rang(b));
}

/** La station la moins chère pour un carburant, ou null. */
export function moinsChere(stations: PrixStation[], carburant: Carburant): { id: string; nom: string; prix: number } | null {
  if (carburant === "electrique") return null;
  let meilleure: { id: string; nom: string; prix: number } | null = null;
  for (const s of stations) {
    const p = s.prix[carburant];
    if (p !== undefined && (!meilleure || p < meilleure.prix)) meilleure = { id: s.id, nom: s.nom, prix: p };
  }
  return meilleure;
}

export const prixLisible = (p: number) => `${p.toFixed(3).replace(".", ",")} €`;
