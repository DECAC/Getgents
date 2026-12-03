/**
 * Semur-Montbard — règles du covoiturage. Module PUR : validation des saisies,
 * ce que chacun VOIT d'une annonce, et qui prévenir.
 *
 * Deux règles de confidentialité, décidées avec l'éditeur (03/12), qui ne
 * dépendent d'aucun écran : le TÉLÉPHONE et l'ADRESSE précise du rendez-vous
 * ne sortent qu'entre deux personnes dont l'accord est ACCEPTÉ. Avant, on voit
 * un prénom, un train, une heure et une commune. L'inscription est ouverte à
 * tout porteur du lien : sans cette règle, la liste deviendrait un annuaire
 * des numéros et des heures d'absence des voisins.
 */
import { ajouterJours, jourSemaine, periodeLe, trainParId, type Sens } from "./horaires";

export type Frequence = "occasionnel" | "regulier";
export type Rythme = "fixes" | "variables";
export type Role = "conducteur" | "passager" | "les2";
export type Carburant = "gazole" | "e10" | "sp98" | "electrique";
export type Sorte = "offre" | "demande";
export type StatutAccord = "envoyee" | "acceptee" | "refusee" | "annulee";

export interface Profil {
  prenom: string;
  telephone: string;
  frequence: Frequence;
  rythme: Rythme | null;
  /** Jours fixes (1 = lundi … 7 = dimanche), pour un régulier à jours fixes. */
  jours: number[];
  role: Role;
  trainAller: string | null;
  trainRetour: string | null;
  carburant: Carburant;
  notifEmail: boolean;
}

export interface Compte extends Profil {
  id: string;
  email: string;
  /** Faux tant que le profil n'a jamais été enregistré (compte créé au premier code). */
  complet: boolean;
  /** Nom de famille : jamais montré aux autres voyageurs (prénom seulement). */
  nom: string;
  /** Faux pour un compte d'avant le mot de passe : il est invité à en choisir un. */
  aMotDePasse: boolean;
  /** Incrémentée à chaque nouveau mot de passe ; une session d'une autre version tombe. */
  sessionVersion: number;
}

export interface Annonce {
  id: string;
  compteId: string;
  sorte: Sorte;
  jour: string;
  trainId: string;
  places: number | null;
  depart: string | null;
  adresse: string | null;
  annulee: boolean;
  creeLe: string;
}

export interface Accord {
  id: string;
  annonceId: string;
  /** L'AUTRE partie : le passager qui demande une place, ou le conducteur qui propose de prendre. */
  compteId: string;
  statut: StatutAccord;
  creeLe: string;
}

export const PRENOM_MAX = 40;
export const ADRESSE_MAX = 200;
export const PLACES_MAX = 6;
/** On publie pour les deux semaines à venir, pas au-delà. */
export const HORIZON_JOURS = 14;
/** Annonces actives par compte : de quoi couvrir deux semaines aller-retour. */
export const ANNONCES_MAX = 30;
/** Une nouvelle annonce ne prévient pas plus de monde que ça. */
export const DESTINATAIRES_MAX = 50;

const FREQUENCES: Frequence[] = ["occasionnel", "regulier"];
const RYTHMES: Rythme[] = ["fixes", "variables"];
const ROLES: Role[] = ["conducteur", "passager", "les2"];
const CARBURANTS: Carburant[] = ["gazole", "e10", "sp98", "electrique"];

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const texte = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** « 06 12 34 56 78 » depuis « 0612345678 », « +33 6 12 34 56 78 »… ; null si ce n'est pas un numéro français. */
export function normaliserTelephone(v: unknown): string | null {
  const brut = texte(v).replace(/[\s.\-()]/g, "");
  const national = brut.startsWith("+33") ? "0" + brut.slice(3) : brut.startsWith("0033") ? "0" + brut.slice(4) : brut;
  if (!/^0[1-9]\d{8}$/.test(national)) return null;
  return national.replace(/(\d{2})(?=\d)/g, "$1 ");
}

/** « 06 12 34 56 78 » → « +33612345678 » pour les liens sms: et tel:. */
export const telephoneInternational = (t: string) => "+33" + t.replace(/\s/g, "").slice(1);

export const heureValide = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export function lireProfil(brut: unknown): Resultat<Profil> {
  const d = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const prenom = texte(d.prenom);
  if (!prenom || prenom.length > PRENOM_MAX) return { ok: false, erreur: "Indiquez votre prénom." };
  const telephone = normaliserTelephone(d.telephone);
  if (!telephone) return { ok: false, erreur: "Indiquez un numéro de téléphone français (10 chiffres)." };
  const frequence = FREQUENCES.find((f) => f === d.frequence);
  if (!frequence) return { ok: false, erreur: "Indiquez si vous voyagez occasionnellement ou régulièrement." };
  const role = ROLES.find((r) => r === d.role);
  if (!role) return { ok: false, erreur: "Indiquez si vous êtes conducteur, passager ou les deux." };
  const carburant = CARBURANTS.find((c) => c === d.carburant) ?? "gazole";
  let rythme: Rythme | null = null;
  let jours: number[] = [];
  if (frequence === "regulier") {
    rythme = RYTHMES.find((r) => r === d.rythme) ?? null;
    if (!rythme) return { ok: false, erreur: "Indiquez si vos jours sont fixes ou variables." };
    if (rythme === "fixes") {
      jours = Array.from(new Set((Array.isArray(d.jours) ? d.jours : []).filter((j): j is number => Number.isInteger(j) && j >= 1 && j <= 7))).sort();
      if (!jours.length) return { ok: false, erreur: "Cochez au moins un jour de voyage." };
    }
  }
  const train = (v: unknown, sens: Sens) => {
    const t = typeof v === "string" ? trainParId(v) : undefined;
    return t && t.sens === sens ? t.id : null;
  };
  return {
    ok: true,
    valeur: {
      prenom,
      telephone,
      frequence,
      rythme,
      jours,
      role,
      trainAller: train(d.trainAller, "aller"),
      trainRetour: train(d.trainRetour, "retour"),
      carburant,
      notifEmail: d.notifEmail !== false,
    },
  };
}

export interface SaisieAnnonce {
  sorte: Sorte;
  jour: string;
  trainId: string;
  places: number | null;
  depart: string | null;
  adresse: string | null;
}

export function lireAnnonce(brut: unknown, aujourdhui: string): Resultat<SaisieAnnonce> {
  const d = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const sorte = d.sorte === "offre" || d.sorte === "demande" ? d.sorte : null;
  if (!sorte) return { ok: false, erreur: "Annonce illisible." };
  const jour = typeof d.jour === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.jour) ? d.jour : "";
  if (!jour || jour < aujourdhui || jour > ajouterJours(aujourdhui, HORIZON_JOURS))
    return { ok: false, erreur: `Choisissez un jour dans les ${HORIZON_JOURS} prochains jours.` };
  const train = typeof d.trainId === "string" ? trainParId(d.trainId) : undefined;
  if (!train || !periodeLe(train, jour)) return { ok: false, erreur: "Ce train ne circule pas ce jour-là." };
  if (sorte === "demande") return { ok: true, valeur: { sorte, jour, trainId: train.id, places: null, depart: null, adresse: null } };
  const places = Number(d.places);
  if (!Number.isInteger(places) || places < 1 || places > PLACES_MAX) return { ok: false, erreur: `Entre 1 et ${PLACES_MAX} places.` };
  if (!heureValide(d.depart)) return { ok: false, erreur: "Indiquez l'heure de départ (HH:MM)." };
  const adresse = texte(d.adresse);
  if (adresse.length < 5 || adresse.length > ADRESSE_MAX) return { ok: false, erreur: "Indiquez l'adresse du rendez-vous." };
  return { ok: true, valeur: { sorte, jour, trainId: train.id, places, depart: d.depart, adresse } };
}

/**
 * Ce que TOUT LE MONDE voit du rendez-vous : la commune. « 4 rue X, 21140
 * Semur-en-Auxois » → « Semur-en-Auxois ». Sans code postal reconnaissable,
 * rien : l'adresse entière pourrait fuiter par un mauvais découpage.
 */
export function communeDe(adresse: string | null): string | null {
  const m = adresse ? /\b\d{5}\s+([^,\d][^,]*)$/.exec(adresse.trim()) : null;
  return m ? m[1].trim() : null;
}

export const accordActif = (a: Accord) => a.statut === "envoyee" || a.statut === "acceptee";

export function placesRestantes(annonce: Annonce, accords: Accord[]): number | null {
  if (annonce.sorte !== "offre" || annonce.places === null) return null;
  const prises = accords.filter((a) => a.annonceId === annonce.id && a.statut === "acceptee").length;
  return Math.max(0, annonce.places - prises);
}

export interface Contact {
  prenom: string;
  telephone: string;
}

export interface VueAnnonce {
  id: string;
  sorte: Sorte;
  jour: string;
  trainId: string;
  auteur: string;
  auteurRegulier: boolean;
  places: number | null;
  restantes: number | null;
  depart: string | null;
  /** Commune seule — sauf pour l'auteur et la personne acceptée. */
  lieu: string | null;
  adresse: string | null;
  estMoi: boolean;
  monAccord: { id: string; statut: StatutAccord } | null;
  /** Pour l'auteur : les accords reçus (prénom seul tant qu'ils ne sont pas acceptés). */
  recus: { id: string; prenom: string; statut: StatutAccord; telephone: string | null }[];
  /** Pour la personne acceptée : le numéro de l'auteur. */
  contact: Contact | null;
}

/** Ce que `moiId` voit d'une annonce. Les numéros ne sortent QUE d'un accord accepté. */
export function vueAnnonce(annonce: Annonce, accords: Accord[], comptes: Map<string, Compte>, moiId: string): VueAnnonce {
  const auteur = comptes.get(annonce.compteId);
  const lies = accords.filter((a) => a.annonceId === annonce.id);
  const estMoi = annonce.compteId === moiId;
  const mien = lies.find((a) => a.compteId === moiId && a.statut !== "annulee") ?? null;
  const accepte = mien?.statut === "acceptee";
  return {
    id: annonce.id,
    sorte: annonce.sorte,
    jour: annonce.jour,
    trainId: annonce.trainId,
    auteur: auteur?.prenom ?? "Un voyageur",
    auteurRegulier: auteur?.frequence === "regulier",
    places: annonce.places,
    restantes: placesRestantes(annonce, accords),
    depart: annonce.depart,
    lieu: communeDe(annonce.adresse),
    adresse: estMoi || accepte ? annonce.adresse : null,
    estMoi,
    monAccord: mien ? { id: mien.id, statut: mien.statut } : null,
    recus: estMoi
      ? lies
          .filter((a) => a.statut !== "annulee")
          .map((a) => {
            const c = comptes.get(a.compteId);
            return { id: a.id, prenom: c?.prenom ?? "Un voyageur", statut: a.statut, telephone: a.statut === "acceptee" ? (c?.telephone ?? null) : null };
          })
      : [],
    contact: accepte && auteur ? { prenom: auteur.prenom, telephone: auteur.telephone } : null,
  };
}

/** Le compte voyage-t-il ce jour-là ? Un régulier à jours variables : on ne sait pas, donc oui. */
export function voyageLe(c: Compte, jour: string): boolean {
  if (c.frequence !== "regulier") return false;
  if (c.rythme === "variables") return true;
  return c.jours.includes(jourSemaine(jour));
}

export const trainHabituel = (c: Compte, sens: Sens) => (sens === "aller" ? c.trainAller : c.trainRetour);
const conduit = (c: Compte) => c.role === "conducteur" || c.role === "les2";
const monte = (c: Compte) => c.role === "passager" || c.role === "les2";

/**
 * Qui prévenir d'une nouvelle annonce :
 *  - offre : ceux qui CHERCHENT ce train ce jour-là, et les passagers
 *    réguliers dont c'est le train habituel ce jour-là ;
 *  - demande : les conducteurs qui PROPOSENT ce train ce jour-là avec une
 *    place libre, et les conducteurs réguliers dont c'est le train habituel.
 * Jamais l'auteur, jamais un profil incomplet, jamais qui a coupé l'e-mail.
 */
export function destinatairesNouvelleAnnonce(annonce: Annonce, comptes: Compte[], annonces: Annonce[], accords: Accord[]): Compte[] {
  const train = trainParId(annonce.trainId);
  if (!train) return [];
  const memeTrain = annonces.filter((a) => !a.annulee && a.jour === annonce.jour && a.trainId === annonce.trainId && a.id !== annonce.id);
  const interesses = new Set(
    memeTrain
      .filter((a) => (annonce.sorte === "offre" ? a.sorte === "demande" : a.sorte === "offre" && (placesRestantes(a, accords) ?? 0) > 0))
      .map((a) => a.compteId)
  );
  return comptes
    .filter((c) => c.id !== annonce.compteId && c.complet && c.notifEmail)
    .filter(
      (c) =>
        interesses.has(c.id) ||
        ((annonce.sorte === "offre" ? monte(c) : conduit(c)) && voyageLe(c, annonce.jour) && trainHabituel(c, train.sens) === train.id)
    )
    .slice(0, DESTINATAIRES_MAX);
}

/** Qui prévenir d'un changement d'horaire : ceux dont c'est le train habituel, et ceux qui ont une annonce ou un accord dessus à partir de la date. */
export function destinatairesChangement(trainId: string, du: string, comptes: Compte[], annonces: Annonce[], accords: Accord[]): Compte[] {
  const concernees = annonces.filter((a) => !a.annulee && a.trainId === trainId && a.jour >= du);
  const ids = new Set(concernees.map((a) => a.compteId));
  const parAnnonce = new Set(concernees.map((a) => a.id));
  for (const a of accords) if (accordActif(a) && parAnnonce.has(a.annonceId)) ids.add(a.compteId);
  return comptes.filter((c) => c.complet && c.notifEmail && (ids.has(c.id) || c.trainAller === trainId || c.trainRetour === trainId));
}

/** Résumé d'un jour pour la vue « Cette semaine ». */
export function resumeJour(jour: string, annonces: Annonce[], accords: Accord[], moi: Compte | null) {
  const du = annonces.filter((a) => !a.annulee && a.jour === jour);
  const places = du.reduce((n, a) => n + (placesRestantes(a, accords) ?? 0), 0);
  const cherchent = du.filter((a) => a.sorte === "demande" && !accords.some((x) => x.annonceId === a.id && x.statut === "acceptee")).length;
  const mesAnnonces = moi ? du.some((a) => a.compteId === moi.id) : false;
  const mesAccords = moi ? accords.some((x) => x.compteId === moi.id && accordActif(x) && du.some((a) => a.id === x.annonceId)) : false;
  return { jour, places, cherchent, moi: mesAnnonces || mesAccords || (moi ? voyageLe(moi, jour) && moi.rythme === "fixes" : false) };
}
