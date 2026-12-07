import { createHmac } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ajouterJours, aujourdhuiParis, trainsDuJour, heureReference, periodeLe, trainParId } from "@/lib/covoit/horaires";
import type { DonneesPartage } from "@/lib/covoit/partage";
import { communeDe, placesRestantes, vueAnnonce, type Compte } from "@/lib/covoit/regles";
import { COOKIE_SESSION, DUREE_SESSION_MS, lireSession, signerSession } from "@/lib/covoit/session";
import { accordsDe, annoncesEntre, comptesParIds, CovoitIndisponible, lireAnnonce, lireCompte } from "@/lib/server/covoit/stockage";

/** Clé des sessions, dérivée de SECRET_BOX_KEY (déjà requise en production). */
export function cleSession(): string {
  const base = process.env.SECRET_BOX_KEY;
  if (base) return createHmac("sha256", base).update("getgents:semur-montbard-session").digest("hex");
  return process.env.NODE_ENV === "production" ? "" : "cle-semur-montbard-developpement";
}

/**
 * Le voyageur connecté. La version du cookie doit être celle du compte
 * (héritée du mot de passe ; elle permettrait de déconnecter tous les appareils).
 */
export async function compteConnecte(): Promise<Compte | null> {
  const session = lireSession(cleSession(), (await cookies()).get(COOKIE_SESSION)?.value);
  if (!session) return null;
  const c = await lireCompte(session.id);
  return c && c.sessionVersion === session.version ? c : null;
}

export async function idConnecte(): Promise<string | null> {
  return (await compteConnecte())?.id ?? null;
}

const optionsCookie = (maxAgeMs: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: Math.floor(maxAgeMs / 1000),
});

export function poserSession(r: NextResponse, compteId: string, version: number): NextResponse {
  r.cookies.set(COOKIE_SESSION, signerSession(cleSession(), compteId, version, Date.now() + DUREE_SESSION_MS), optionsCookie(DUREE_SESSION_MS));
  return r;
}

export function effacerSession(r: NextResponse): NextResponse {
  r.cookies.set(COOKIE_SESSION, "", { path: "/", maxAge: 0 });
  // Preuve d'adresse du temps du mot de passe (retiré le 07/12) : effacée si elle traîne.
  r.cookies.set("gg_semur_montbard_verif", "", { path: "/", maxAge: 0 });
  return r;
}

export const erreur = (status: number, message: string) => NextResponse.json({ erreur: message }, { status });

/** Enveloppe d'une route : 503 lisible si la migration manque, 500 journalisé sinon. */
export async function enveloppe(f: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof CovoitIndisponible) return erreur(503, "Le service est momentanément indisponible.");
    console.error(JSON.stringify({ tag: "getgents:semur-montbard", event: "erreur", detail: (e as Error).message }));
    return erreur(500, "Une erreur est survenue. Réessayez dans un instant.");
  }
}

/** Jours affichés : aujourd'hui et les 7 suivants. */
export const JOURS_AFFICHES = 8;

/**
 * Tout ce que l'écran affiche, avec les règles de visibilité appliquées.
 * `moi` null : un visiteur sans compte — prénoms, trains, heures et communes,
 * jamais un numéro ni une adresse (parcours allégé, 07/12).
 */
export async function etatPour(moi: Compte | null) {
  const aujourdhui = aujourdhuiParis();
  const fin = ajouterJours(aujourdhui, JOURS_AFFICHES - 1);
  const annonces = await annoncesEntre(aujourdhui, fin);
  const accords = await accordsDe(annonces.map((a) => a.id));
  const comptes = await comptesParIds([...annonces.map((a) => a.compteId), ...accords.map((a) => a.compteId)]);
  const jours = Array.from({ length: JOURS_AFFICHES }, (_, i) => ajouterJours(aujourdhui, i));
  return {
    aujourdhui,
    jours: jours.map((jour) => ({
      jour,
      trains: trainsDuJour(jour).map(({ train, periode }) => ({
        id: train.id,
        sens: train.sens,
        depart: periode.depart,
        arrivee: periode.arrivee,
        heure: heureReference(train, periode),
        annonces: annonces.filter((a) => a.jour === jour && a.trainId === train.id).map((a) => vueAnnonce(a, accords, comptes, moi?.id ?? null)),
      })),
    })),
  };
}

/** L'annonce et l'auteur, pour une action ; null si introuvable ou annulée. */
export async function annonceActive(id: string) {
  const a = await lireAnnonce(id);
  if (!a || a.annulee || a.jour < aujourdhuiParis()) return null;
  return a;
}


/**
 * Ce que montre l'aperçu d'une PLACE partagée (WhatsApp…) : null pour une
 * demande, une annonce retirée ou passée, ou si le service est indisponible —
 * l'aperçu retombe alors sur celui de l'application.
 */
export async function donneesPartage(id: string): Promise<DonneesPartage | null> {
  try {
    const a = await annonceActive(id);
    if (!a || a.sorte !== "offre") return null;
    const train = trainParId(a.trainId);
    const periode = train ? periodeLe(train, a.jour) : null;
    if (!train || !periode) return null;
    const [accords, auteur] = await Promise.all([accordsDe([a.id]), lireCompte(a.compteId)]);
    return { train, periode, jour: a.jour, restantes: placesRestantes(a, accords) ?? 0, prenom: auteur?.prenom || null, lieu: communeDe(a.adresse) };
  } catch (e) {
    console.warn(JSON.stringify({ source: "getgents:semur-montbard", event: "apercu_annonce_echoue", erreur: (e as Error).message }));
    return null;
  }
}
