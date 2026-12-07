/**
 * Semur-Montbard — partage d'une PLACE proposée (WhatsApp surtout). Module PUR.
 *
 * Chaque annonce a son adresse (`/semur-montbard/annonce/<id>`) dont l'aperçu
 * (titre + vignette) dit l'essentiel : « 3 places pour le mercredi 9 décembre,
 * train de 07:05 ». Ce que montre l'aperçu, tout le groupe le voit et WhatsApp
 * le garde en cache : jamais d'adresse précise ni de numéro — seulement ce
 * qu'un visiteur sans compte voit déjà (prénom, commune, train, heure).
 */

import { dateLisible, heureReference, type Periode, type Train } from "./horaires";

export interface DonneesPartage {
  train: Train;
  periode: Periode;
  jour: string;
  /** Places encore libres au moment où l'aperçu est lu. */
  restantes: number;
  prenom: string | null;
  lieu: string | null;
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Chemin de la page d'une annonce. */
export const cheminAnnonce = (id: string) => `/semur-montbard/annonce/${encodeURIComponent(id)}`;

/** « 3 places pour le mercredi 9 décembre, train de 07:05 » ; « Complet » quand il n'en reste plus. */
export function titrePartage(d: DonneesPartage): string {
  const quoi = d.restantes > 0 ? pluriel(d.restantes, "place") : "Complet";
  return `${quoi} pour le ${dateLisible(d.jour)}, train de ${heureReference(d.train, d.periode)}`;
}

/** Le trajet, en clair : sens du train et ce que fait le conducteur. */
export function sousTitrePartage(d: DonneesPartage): string {
  const qui = `${d.prenom || "Un voyageur"} propose`;
  return d.train.sens === "aller"
    ? `${qui} de vous conduire à la gare de Montbard${d.lieu ? `, au départ de ${d.lieu}` : ""}. TGV pour Paris à ${d.periode.depart}.`
    : `${qui} de vous ramener de la gare de Montbard à l'arrivée du TGV de Paris (${d.periode.arrivee}).`;
}

/**
 * Texte prérempli de WhatsApp : le titre (si l'aperçu ne s'affiche pas, il
 * reste l'essentiel) puis le lien. Le détail est dans l'aperçu : le répéter
 * doublait la bulle.
 */
export function messageWhatsApp(d: DonneesPartage, lien: string): string {
  return `🚗 ${titrePartage(d)}\nRéservez ici : ${lien}`;
}

export const lienWhatsApp = (texte: string) => `https://wa.me/?text=${encodeURIComponent(texte)}`;
