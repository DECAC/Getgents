/**
 * Semur-Montbard — règles du covoiturage. Module PUR : validation des saisies,
 * ce que chacun VOIT d'une annonce, et qui prévenir.
 *
 * Deux règles de confidentialité, décidées avec l'éditeur (03/12), qui ne
 * dépendent d'aucun écran : le TÉLÉPHONE et l'ADRESSE précise du rendez-vous
 * ne sortent qu'entre deux personnes dont l'accord est ACCEPTÉ. Avant, on voit
 * un prénom, un train, une heure et une commune — y compris SANS compte
 * (parcours allégé du 07/12 : on regarde d'abord, on s'identifie pour agir).
 */
import { ajouterJours, periodeLe, trainParId, TRAINS } from "./horaires";

export type Carburant = "gazole" | "e10" | "sp98" | "electrique";
export const CARBURANTS: Carburant[] = ["gazole", "e10", "sp98", "electrique"];
export type Sorte = "offre" | "demande";
export type StatutAccord = "envoyee" | "acceptee" | "refusee" | "annulee";

/** Ce que le voyageur saisit : prénom et téléphone, rien d'autre (parcours allégé, 07/12). */
export interface Profil {
  prenom: string;
  telephone: string;
  notifEmail: boolean;
}

export interface Compte extends Profil {
  id: string;
  email: string;
  /** Faux tant que prénom et téléphone n'ont jamais été donnés (compte créé au premier code). */
  complet: boolean;
  /** Trains « suivis » (cloche) : un e-mail dès qu'une place ou une demande y apparaît, tous les jours. */
  trainsSuivis: string[];
  /** Version des sessions de ce compte (héritée du mot de passe, retiré le 07/12) : une session d'une autre version tombe. */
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
  /** L'AUTRE partie : le passager qui demande une place, ou le conducteur qui propose une place. */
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
  return { ok: true, valeur: { prenom, telephone, notifEmail: d.notifEmail !== false } };
}

/** Un train connu, ou null. */
export const trainConnu = (v: unknown): string | null => (typeof v === "string" && trainParId(v) ? v : null);

/** Ajoute ou retire un train suivi ; l'ordre suit l'horaire, les identifiants inconnus tombent. */
export function basculerSuivi(suivis: string[], trainId: string, suivre: boolean): string[] {
  const set = new Set(suivis.filter((id) => trainParId(id)));
  if (suivre) set.add(trainId);
  else set.delete(trainId);
  return TRAINS.map((t) => t.id).filter((id) => set.has(id));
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

/** Au plus un aller et un retour par jour, sur tout l'horizon. */
export const LOT_MAX = 2 * (HORIZON_JOURS + 1);

/**
 * Une publication groupée : des allers et des retours, sur un ou plusieurs
 * jours (« aller mardi, retour jeudi », ou « aller du lundi au vendredi »).
 * Tout est lu AVANT de créer quoi que ce soit. Même sorte partout (une offre
 * et une demande ne se publient pas ensemble) ; au plus UN train par sens et
 * par jour : on ne conduit pas deux allers le même matin.
 */
export function lireLot(brutes: unknown[], aujourdhui: string): Resultat<SaisieAnnonce[]> {
  if (!brutes.length) return { ok: false, erreur: "Choisissez au moins un train." };
  if (brutes.length > LOT_MAX) return { ok: false, erreur: "Trop de trajets d'un coup." };
  const saisies: SaisieAnnonce[] = [];
  const pris = new Set<string>();
  for (const b of brutes) {
    const lu = lireAnnonce(b, aujourdhui);
    if (!lu.ok) return lu;
    const x = lu.valeur;
    if (saisies.length && x.sorte !== saisies[0].sorte) return { ok: false, erreur: "Annonce illisible." };
    const cle = `${trainParId(x.trainId)?.sens}|${x.jour}`;
    if (pris.has(cle)) return { ok: false, erreur: "Un seul aller et un seul retour par jour." };
    pris.add(cle);
    saisies.push(x);
  }
  saisies.sort((a, b) => (a.jour === b.jour ? (trainParId(a.trainId)?.sens === "aller" ? -1 : 1) : a.jour < b.jour ? -1 : 1));
  return { ok: true, valeur: saisies };
}

export interface Modification {
  places: number;
  depart: string;
  adresse: string;
}

/**
 * Modifier une offre : places, heure, lieu. On ne descend pas sous le nombre
 * de passagers déjà acceptés (`acceptes`) : il faudrait d'abord annuler l'un d'eux.
 */
export function lireModification(brut: unknown, acceptes: number): Resultat<Modification> {
  const d = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const places = Number(d.places);
  if (!Number.isInteger(places) || places < 1 || places > PLACES_MAX) return { ok: false, erreur: `Entre 1 et ${PLACES_MAX} places.` };
  if (places < acceptes)
    return { ok: false, erreur: `${acceptes} passager${acceptes > 1 ? "s sont" : " est"} déjà accepté${acceptes > 1 ? "s" : ""} : gardez au moins ${acceptes} place${acceptes > 1 ? "s" : ""}.` };
  if (!heureValide(d.depart)) return { ok: false, erreur: "Indiquez l'heure (HH:MM)." };
  const adresse = texte(d.adresse);
  if (adresse.length < 5 || adresse.length > ADRESSE_MAX) return { ok: false, erreur: "Indiquez le lieu du rendez-vous." };
  return { ok: true, valeur: { places, depart: d.depart, adresse } };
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
  places: number | null;
  restantes: number | null;
  depart: string | null;
  /** Commune seule — sauf pour l'auteur et la personne acceptée. */
  lieu: string | null;
  adresse: string | null;
  estMoi: boolean;
  monAccord: { id: string; statut: StatutAccord } | null;
  /** Pour l'auteur : les accords reçus (prénom seul tant qu'ils ne sont pas acceptés). */
  recus: { id: string; prenom: string; statut: StatutAccord; telephone: string | null; creeLe: string }[];
  /** Pour la personne acceptée : le numéro de l'auteur. */
  contact: Contact | null;
}

/**
 * Ce que `moiId` voit d'une annonce ; `null` = un visiteur sans compte, qui
 * voit ce que voit tout le monde. Les numéros ne sortent QUE d'un accord accepté.
 */
export function vueAnnonce(annonce: Annonce, accords: Accord[], comptes: Map<string, Compte>, moiId: string | null): VueAnnonce {
  const auteur = comptes.get(annonce.compteId);
  const lies = accords.filter((a) => a.annonceId === annonce.id);
  const estMoi = moiId !== null && annonce.compteId === moiId;
  const mien = moiId === null ? null : (lies.find((a) => a.compteId === moiId && a.statut !== "annulee") ?? null);
  const accepte = mien?.statut === "acceptee";
  return {
    id: annonce.id,
    sorte: annonce.sorte,
    jour: annonce.jour,
    trainId: annonce.trainId,
    auteur: auteur?.prenom || "Un voyageur",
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
            return {
              id: a.id,
              prenom: c?.prenom || "Un voyageur",
              statut: a.statut,
              telephone: a.statut === "acceptee" ? (c?.telephone ?? null) : null,
              creeLe: a.creeLe,
            };
          })
      : [],
    contact: accepte && auteur ? { prenom: auteur.prenom, telephone: auteur.telephone } : null,
  };
}

/**
 * Qui prévenir d'une nouvelle annonce : ceux qui SUIVENT ce train (cloche),
 * et ceux qui ont sur ce train ce jour-là l'annonce d'en face (une demande
 * pour une offre ; une offre avec une place libre pour une demande).
 * Jamais l'auteur, jamais un profil incomplet, jamais qui a coupé l'e-mail.
 */
export function destinatairesNouvelleAnnonce(annonce: Annonce, comptes: Compte[], annonces: Annonce[], accords: Accord[]): Compte[] {
  if (!trainParId(annonce.trainId)) return [];
  const memeTrain = annonces.filter((a) => !a.annulee && a.jour === annonce.jour && a.trainId === annonce.trainId && a.id !== annonce.id);
  const interesses = new Set(
    memeTrain
      .filter((a) => (annonce.sorte === "offre" ? a.sorte === "demande" : a.sorte === "offre" && (placesRestantes(a, accords) ?? 0) > 0))
      .map((a) => a.compteId)
  );
  return comptes
    .filter((c) => c.id !== annonce.compteId && c.complet && c.notifEmail)
    .filter((c) => interesses.has(c.id) || c.trainsSuivis.includes(annonce.trainId))
    .slice(0, DESTINATAIRES_MAX);
}

/** Qui prévenir d'un changement d'horaire : ceux qui suivent le train, et ceux qui ont une annonce ou un accord dessus à partir de la date. */
export function destinatairesChangement(trainId: string, du: string, comptes: Compte[], annonces: Annonce[], accords: Accord[]): Compte[] {
  const concernees = annonces.filter((a) => !a.annulee && a.trainId === trainId && a.jour >= du);
  const ids = new Set(concernees.map((a) => a.compteId));
  const parAnnonce = new Set(concernees.map((a) => a.id));
  for (const a of accords) if (accordActif(a) && parAnnonce.has(a.annonceId)) ids.add(a.compteId);
  return comptes.filter((c) => c.complet && c.notifEmail && (ids.has(c.id) || c.trainsSuivis.includes(trainId)));
}
