/**
 * Semur-Montbard — mots de passe. Module PUR (crypto de Node seulement).
 *
 * scrypt (N = 2^14, r = 8, p = 1), sel de 16 octets, empreinte de 64 octets,
 * comparée en temps constant. Format rangé : `scrypt$N$r$p$sel$empreinte`
 * (base64url) — les paramètres voyagent avec l'empreinte, on pourra les
 * relever sans invalider les anciens mots de passe.
 */
import { randomBytes, scrypt, timingSafeEqual } from "crypto";

export const MDP_MIN = 8;
export const MDP_MAX = 200;
/** Échecs consécutifs avant blocage, et durée du blocage. */
export const ECHECS_MAX = 5;
export const BLOCAGE_MS = 15 * 60 * 1000;

const N = 16384;
const R = 8;
const P = 1;
const LONGUEUR = 64;

function deriver(mdp: string, sel: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((ok, ko) =>
    scrypt(mdp.normalize("NFC"), sel, LONGUEUR, { N: n, r, p, maxmem: 256 * n * r }, (e, cle) => (e ? ko(e) : ok(cle))),
  );
}

export async function hacherMotDePasse(mdp: string): Promise<string> {
  const sel = randomBytes(16);
  const cle = await deriver(mdp, sel, N, R, P);
  return `scrypt$${N}$${R}$${P}$${sel.toString("base64url")}$${cle.toString("base64url")}`;
}

export async function verifierMotDePasse(mdp: string, range: string | null | undefined): Promise<boolean> {
  if (!range) return false;
  const [algo, n, r, p, sel, empreinte] = range.split("$");
  const nn = Number(n);
  const rr = Number(r);
  const pp = Number(p);
  if (algo !== "scrypt" || !sel || !empreinte || !(nn >= 1024 && nn <= 1 << 20) || !(rr >= 1 && rr <= 32) || !(pp >= 1 && pp <= 16)) return false;
  const attendue = Buffer.from(empreinte, "base64url");
  const cle = await deriver(mdp, Buffer.from(sel, "base64url"), nn, rr, pp);
  return cle.length === attendue.length && timingSafeEqual(cle, attendue);
}

/** Le mot de passe saisi, ou un message d'erreur. Aucune règle de composition : la longueur suffit. */
export function lireMotDePasse(v: unknown): { ok: true; valeur: string } | { ok: false; erreur: string } {
  if (typeof v !== "string" || v.length < MDP_MIN) return { ok: false, erreur: `Choisissez un mot de passe d'au moins ${MDP_MIN} caractères.` };
  if (v.length > MDP_MAX) return { ok: false, erreur: "Ce mot de passe est trop long." };
  return { ok: true, valeur: v };
}

/** Prénom (40 caractères, comme le profil) ou nom (60), espaces resserrés. */
export function lireNom(v: unknown, quoi: "prénom" | "nom"): { ok: true; valeur: string } | { ok: false; erreur: string } {
  const t = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (!t) return { ok: false, erreur: `Indiquez votre ${quoi}.` };
  if (t.length > (quoi === "prénom" ? 40 : 60)) return { ok: false, erreur: `Votre ${quoi} est trop long.` };
  return { ok: true, valeur: t };
}

export const MESSAGE_IDENTIFIANTS = "E-mail ou mot de passe incorrect.";
