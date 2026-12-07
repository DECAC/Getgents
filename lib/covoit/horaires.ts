/**
 * Semur-Montbard — horaires des TGV directs Montbard ⇄ Paris-Gare-de-Lyon.
 * Module PUR.
 *
 * Les horaires sont des DONNÉES du dépôt, pas un écran d'administration
 * (décision de l'éditeur, 03/12) : on les change ici, par une session Claude
 * Code, et le déploiement suffit. Chaque train garde son IDENTIFIANT d'une
 * période à l'autre : une annonce porte (train, jour), son heure se lit à la
 * date du jour — elle « suit » donc un changement d'horaire sans migration.
 *
 * Un changement à annoncer = une période dont `du` est fixé : la tâche horaire
 * prévient UNE fois les voyageurs concernés (`changementsAAnnoncer`).
 *
 * Hypothèse NON vérifiée : ces trains circulent tous les jours. Si un train
 * ne circule pas certains jours, ajouter `jours` à sa période.
 *
 * Source : relevé de l'éditeur le 03/12/2026. À RECONFIRMER après le
 * changement de service du 13/12/2026 (seul le retour du soir est connu).
 */

export type Sens = "aller" | "retour";

export interface Periode {
  /** Premier jour (AAAA-MM-JJ, inclus) ; absent = depuis toujours. */
  du?: string;
  /** Heure de départ (Montbard pour l'aller, Paris-Gare-de-Lyon pour le retour). */
  depart: string;
  /** Heure d'arrivée (Paris pour l'aller, Montbard pour le retour). */
  arrivee: string;
  /** Jours de circulation (1 = lundi … 7 = dimanche) ; absent = tous les jours. */
  jours?: number[];
}

export interface Train {
  id: string;
  sens: Sens;
  /** Périodes dans l'ordre chronologique. */
  periodes: Periode[];
}

export const TRAINS: Train[] = [
  { id: "aller-0705", sens: "aller", periodes: [{ depart: "07:05", arrivee: "08:09" }] },
  { id: "aller-0805", sens: "aller", periodes: [{ depart: "08:05", arrivee: "09:08" }] },
  { id: "aller-1406", sens: "aller", periodes: [{ depart: "14:06", arrivee: "15:12" }] },
  { id: "aller-1737", sens: "aller", periodes: [{ depart: "17:37", arrivee: "18:42" }] },
  { id: "retour-0652", sens: "retour", periodes: [{ depart: "06:52", arrivee: "07:55" }] },
  { id: "retour-1452", sens: "retour", periodes: [{ depart: "14:52", arrivee: "15:54" }] },
  { id: "retour-1652", sens: "retour", periodes: [{ depart: "16:52", arrivee: "17:54" }] },
  {
    id: "retour-soir",
    sens: "retour",
    periodes: [
      { depart: "18:52", arrivee: "19:54" },
      { du: "2026-12-13", depart: "19:18", arrivee: "20:19" },
    ],
  },
];

export const trainParId = (id: string): Train | undefined => TRAINS.find((t) => t.id === id);

/** Jour de la semaine ISO (1 = lundi … 7 = dimanche) d'une date AAAA-MM-JJ. */
export function jourSemaine(jour: string): number {
  const [a, m, j] = jour.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j)).getUTCDay();
  return d === 0 ? 7 : d;
}

/** La période en vigueur à une date, ou null si le train ne circule pas ce jour-là. */
export function periodeLe(train: Train, jour: string): Periode | null {
  let courante: Periode | null = null;
  for (const p of train.periodes) if (!p.du || p.du <= jour) courante = p;
  if (!courante) return null;
  if (courante.jours && !courante.jours.includes(jourSemaine(jour))) return null;
  return courante;
}

/**
 * Heure de RÉFÉRENCE d'un train, celle qu'on affiche en grand et par laquelle
 * on trie : son DÉPART — de Montbard à l'aller, de Paris-Gare-de-Lyon au
 * retour (décision de l'éditeur, 07/12 : c'est l'heure du billet). L'arrivée
 * à Montbard reste l'heure du rendez-vous d'un retour.
 */
export const heureReference = (_train: Train, p: Periode) => p.depart;

/** « Aller · 07:05 » / « Retour · 19:18 » (départ de Paris). */
export function libelleCourt(train: Train, jour: string): string {
  const p = periodeLe(train, jour);
  if (!p) return train.sens === "aller" ? "Aller" : "Retour";
  return train.sens === "aller" ? `Aller · ${p.depart}` : `Retour · ${p.depart}`;
}

/** « 07:05 Montbard → 08:09 Paris » / « 19:18 Paris → 20:19 Montbard ». */
export function libelleComplet(train: Train, jour: string): string {
  const p = periodeLe(train, jour);
  if (!p) return "ne circule pas ce jour-là";
  return train.sens === "aller" ? `${p.depart} Montbard → ${p.arrivee} Paris` : `${p.depart} Paris → ${p.arrivee} Montbard`;
}

/** Trains qui circulent un jour donné, dans l'ordre de leur heure de départ. */
export function trainsDuJour(jour: string): { train: Train; periode: Periode }[] {
  return TRAINS.map((train) => ({ train, periode: periodeLe(train, jour) }))
    .filter((x): x is { train: Train; periode: Periode } => !!x.periode)
    .sort((a, b) => heureReference(a.train, a.periode).localeCompare(heureReference(b.train, b.periode)));
}

export interface Changement {
  trainId: string;
  sens: Sens;
  du: string;
  avant: Periode | null;
  apres: Periode;
  /** Identifie CE changement : il n'est annoncé qu'une fois. */
  signature: string;
}

/**
 * Changements encore à venir (ou du jour) à la date `aujourdhui`. Un
 * changement passé depuis plus de 7 jours n'est plus annoncé : un déploiement
 * tardif ne doit pas réveiller une vieille nouvelle.
 */
export function changementsAAnnoncer(aujourdhui: string, trains: Train[] = TRAINS): Changement[] {
  const limite = ajouterJours(aujourdhui, -7);
  const sortie: Changement[] = [];
  for (const t of trains) {
    t.periodes.forEach((p, i) => {
      if (!p.du || p.du < limite) return;
      const avant = i > 0 ? t.periodes[i - 1] : null;
      sortie.push({ trainId: t.id, sens: t.sens, du: p.du, avant, apres: p, signature: `${t.id}@${p.du}:${p.depart}-${p.arrivee}` });
    });
  }
  return sortie;
}

/** AAAA-MM-JJ + n jours. */
export function ajouterJours(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

/** La date du jour à Paris (AAAA-MM-JJ). `en-CA` rend directement ce format. */
export function aujourdhuiParis(maintenant = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(maintenant);
}

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « mardi 8 décembre ». */
export function dateLisible(jour: string): string {
  const [, m, j] = jour.split("-").map(Number);
  return `${JOURS[jourSemaine(jour) - 1]} ${j === 1 ? "1er" : j} ${MOIS[m - 1]}`;
}

export const JOURS_COURTS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
