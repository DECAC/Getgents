/**
 * Semur-Montbard — session d'un voyageur. Module PUR.
 *
 * Les voyageurs n'ont PAS de compte Getgents : un compte Supabase ferait d'eux
 * des comptes « Getgents Pages » (rubrique Pages ouverte, plafond
 * d'inscriptions contourné). Connexion par un code reçu par e-mail, SANS mot
 * de passe (retiré le 07/12) : un code par nouvel appareil, puis on reste
 * connecté. Le cookie signé porte l'identifiant du voyageur, la version de sa
 * session et une échéance.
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

/**
 * Cookie de session : `id.version.echeance.signature`. La version est celle
 * du compte (`session_version`) au moment de la connexion : l'incrémenter fait
 * tomber les sessions de tous les appareils.
 * Les cookies d'avant le mot de passe (`id.echeance.signature`) restent lus,
 * en version 0 — personne n'est déconnecté par la mise à jour.
 */
export function signerSession(cle: string, compteId: string, version: number, expire: number): string {
  const sig = createHmac("sha256", cle).update(`semur-montbard:${compteId}:${version}:${expire}`).digest("base64url");
  return `${compteId}.${version}.${expire}.${sig}`;
}

const sigAncienne = (cle: string, id: string, expire: number) =>
  createHmac("sha256", cle).update(`semur-montbard:${id}:${expire}`).digest("base64url");

function egales(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface Session {
  id: string;
  version: number;
}

/** Le voyageur et la version de sa session, ou null si le cookie est absent, retouché ou échu. */
export function lireSession(cle: string, valeur: string | undefined, maintenant = Date.now()): Session | null {
  if (!cle || !valeur) return null;
  const parts = valeur.split(".");
  if (parts.length === 3) {
    const [id, exp, sig] = parts;
    const expire = Number(exp);
    if (!id || !sig || !Number.isFinite(expire) || expire < maintenant) return null;
    return egales(sig, sigAncienne(cle, id, expire)) ? { id, version: 0 } : null;
  }
  if (parts.length !== 4) return null;
  const [id, ver, exp, sig] = parts;
  const version = Number(ver);
  const expire = Number(exp);
  if (!id || !sig || !Number.isInteger(version) || version < 0 || !Number.isFinite(expire) || expire < maintenant) return null;
  return egales(sig, signerSession(cle, id, version, expire).split(".")[3]) ? { id, version } : null;
}
