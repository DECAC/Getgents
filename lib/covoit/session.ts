/**
 * Semur-Montbard — session d'un voyageur. Module PUR.
 *
 * Les voyageurs n'ont PAS de compte Getgents : un compte Supabase ferait d'eux
 * des comptes « Getgents Pages » (rubrique Pages ouverte, plafond
 * d'inscriptions contourné). On se connecte par un code reçu par e-mail ; le
 * cookie signé porte l'identifiant du voyageur et une échéance.
 */
import { createHash, createHmac, randomInt, timingSafeEqual } from "crypto";

export const COOKIE_SESSION = "gg_semur_montbard";
export const DUREE_SESSION_MS = 180 * 24 * 3600 * 1000;
export const DUREE_CODE_MS = 10 * 60 * 1000;
export const ESSAIS_MAX = 5;
export const DELAI_RENVOI_MS = 60 * 1000;
/** Codes envoyés à une même adresse sur 24 h. */
export const ENVOIS_MAX_JOUR = 8;

export const nouveauCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const empreinteCode = (email: string, code: string) => createHash("sha256").update(`semur-montbard:${email}:${code}`).digest("hex");

export function normaliserEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

export function signerSession(cle: string, compteId: string, expire: number): string {
  const sig = createHmac("sha256", cle).update(`semur-montbard:${compteId}:${expire}`).digest("base64url");
  return `${compteId}.${expire}.${sig}`;
}

/** L'identifiant du voyageur, ou null si le cookie est absent, retouché ou échu. */
export function lireSession(cle: string, valeur: string | undefined, maintenant = Date.now()): string | null {
  if (!cle || !valeur) return null;
  const [id, exp, sig] = valeur.split(".");
  const expire = Number(exp);
  if (!id || !sig || !Number.isFinite(expire) || expire < maintenant) return null;
  const attendue = signerSession(cle, id, expire).split(".")[2];
  const a = Buffer.from(sig);
  const b = Buffer.from(attendue);
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}
