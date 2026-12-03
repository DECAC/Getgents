import { createHmac } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ajouterJours, aujourdhuiParis, trainsDuJour, heureMontbard } from "@/lib/covoit/horaires";
import { resumeJour, vueAnnonce, type Compte } from "@/lib/covoit/regles";
import { COOKIE_SESSION, DUREE_SESSION_MS, lireSession, signerSession } from "@/lib/covoit/session";
import { accordsDe, annoncesEntre, comptesParIds, CovoitIndisponible, lireAnnonce, lireCompte } from "@/lib/server/covoit/stockage";

/** Clé des sessions, dérivée de SECRET_BOX_KEY (déjà requise en production). */
export function cleSession(): string {
  const base = process.env.SECRET_BOX_KEY;
  if (base) return createHmac("sha256", base).update("getgents:semur-montbard-session").digest("hex");
  return process.env.NODE_ENV === "production" ? "" : "cle-semur-montbard-developpement";
}

export async function idConnecte(): Promise<string | null> {
  return lireSession(cleSession(), (await cookies()).get(COOKIE_SESSION)?.value);
}

export async function compteConnecte(): Promise<Compte | null> {
  const id = await idConnecte();
  return id ? lireCompte(id) : null;
}

export function poserSession(r: NextResponse, compteId: string): NextResponse {
  const expire = Date.now() + DUREE_SESSION_MS;
  r.cookies.set(COOKIE_SESSION, signerSession(cleSession(), compteId, expire), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(DUREE_SESSION_MS / 1000),
  });
  return r;
}

export function effacerSession(r: NextResponse): NextResponse {
  r.cookies.set(COOKIE_SESSION, "", { path: "/", maxAge: 0 });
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

/** Tout ce que l'écran affiche pour ce voyageur, avec les règles de visibilité appliquées. */
export async function etatPour(moi: Compte) {
  const aujourdhui = aujourdhuiParis();
  const fin = ajouterJours(aujourdhui, JOURS_AFFICHES - 1);
  const annonces = await annoncesEntre(aujourdhui, fin);
  const accords = await accordsDe(annonces.map((a) => a.id));
  const comptes = await comptesParIds([...annonces.map((a) => a.compteId), ...accords.map((a) => a.compteId), moi.id]);
  const jours = Array.from({ length: JOURS_AFFICHES }, (_, i) => ajouterJours(aujourdhui, i));
  return {
    aujourdhui,
    jours: jours.map((jour) => ({
      ...resumeJour(jour, annonces, accords, moi),
      trains: trainsDuJour(jour).map(({ train, periode }) => ({
        id: train.id,
        sens: train.sens,
        depart: periode.depart,
        arrivee: periode.arrivee,
        heureMontbard: heureMontbard(train, periode),
        annonces: annonces.filter((a) => a.jour === jour && a.trainId === train.id).map((a) => vueAnnonce(a, accords, comptes, moi.id)),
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

