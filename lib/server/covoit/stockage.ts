import { getSupabaseAdmin } from "@/lib/server/supabase";
import type { Accord, Annonce, Compte, Profil, SaisieAnnonce, StatutAccord } from "@/lib/covoit/regles";

/**
 * Semur-Montbard — stockage (migration 043). Sans Supabase (développement),
 * une mémoire de l'instance le remplace. Une table absente lève
 * `CovoitIndisponible` : les routes répondent 503, rien d'autre ne casse.
 */

export class CovoitIndisponible extends Error {}

interface EtatCode {
  codeHash: string | null;
  codeExpire: number | null;
  essais: number;
  dernierEnvoi: number | null;
  envoisJour: number;
  jourEnvois: string | null;
}

interface Memoire {
  comptes: Map<string, Compte>;
  codes: Map<string, EtatCode>;
  annonces: Map<string, Annonce>;
  accords: Map<string, Accord>;
  changements: Set<string>;
}
const memoire = (): Memoire => {
  const g = globalThis as unknown as { __covoit?: Memoire };
  const m = (g.__covoit ??= { comptes: new Map(), codes: new Map(), annonces: new Map(), accords: new Map(), changements: new Set() });
  // Mémoire d'avant le parcours allégé (rechargement à chaud) : comptes sans trains suivis.
  for (const c of Array.from(m.comptes.values())) if (!Array.isArray(c.trainsSuivis)) m.comptes.set(c.id, { ...c, trainsSuivis: [] });
  return m;
};

function verifier(error: { code?: string; message?: string } | null): void {
  if (!error) return;
  // 42P01 / PGRST205 : table absente (043) ; 42703 : colonne absente (044, 045).
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "42703" || /does not exist|could not find the (table|column)/i.test(error.message ?? ""))
    throw new CovoitIndisponible("migration 043, 044 ou 045 absente");
  throw new Error(error.message);
}

type LigneCompte = {
  id: string; email: string; complet: boolean; prenom: string; telephone: string; notif_email: boolean;
  trains_suivis: string[] | null; session_version: number;
};
// Colonnes d'avant le parcours allégé (nom, mot de passe, fréquence, rôle, trains habituels…) : plus lues.
const COLONNES_COMPTE = "id, email, complet, prenom, telephone, notif_email, trains_suivis, session_version";
const versCompte = (l: LigneCompte): Compte => ({
  id: l.id, email: l.email, complet: l.complet, prenom: l.prenom, telephone: l.telephone, notifEmail: l.notif_email,
  trainsSuivis: l.trains_suivis ?? [], sessionVersion: l.session_version ?? 0,
});

const compteVide = (id: string, email: string): Compte => ({
  id, email, complet: false, prenom: "", telephone: "", notifEmail: true, trainsSuivis: [], sessionVersion: 0,
});

export async function lireCompte(id: string): Promise<Compte | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return memoire().comptes.get(id) ?? null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await sb.from("covoit_comptes").select(COLONNES_COMPTE).eq("id", id).maybeSingle();
  verifier(error);
  return data ? versCompte(data as LigneCompte) : null;
}

/** Le compte de cette adresse, créé s'il n'existe pas (au premier code validé). */
export async function compteDeEmail(email: string): Promise<Compte> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const m = memoire();
    for (const c of Array.from(m.comptes.values())) if (c.email === email) return c;
    const c = compteVide(crypto.randomUUID(), email);
    m.comptes.set(c.id, c);
    return c;
  }
  const { data, error } = await sb.from("covoit_comptes").select(COLONNES_COMPTE).eq("email", email).maybeSingle();
  verifier(error);
  if (data) return versCompte(data as LigneCompte);
  const ins = await sb.from("covoit_comptes").upsert({ email }, { onConflict: "email" }).select(COLONNES_COMPTE).single();
  verifier(ins.error);
  return versCompte(ins.data as LigneCompte);
}

export async function enregistrerProfil(id: string, p: Profil): Promise<Compte | null> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const c = memoire().comptes.get(id);
    if (!c) return null;
    const n = { ...c, ...p, complet: true };
    memoire().comptes.set(id, n);
    return n;
  }
  const { data, error } = await sb
    .from("covoit_comptes")
    .update({ complet: true, prenom: p.prenom, telephone: p.telephone, notif_email: p.notifEmail, maj_le: new Date().toISOString() })
    .eq("id", id)
    .select(COLONNES_COMPTE)
    .maybeSingle();
  verifier(error);
  return data ? versCompte(data as LigneCompte) : null;
}

/** Remplace la liste des trains suivis (cloches). */
export async function enregistrerSuivis(id: string, trainsSuivis: string[]): Promise<Compte | null> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const c = memoire().comptes.get(id);
    if (!c) return null;
    const n = { ...c, trainsSuivis };
    memoire().comptes.set(id, n);
    return n;
  }
  const { data, error } = await sb
    .from("covoit_comptes")
    .update({ trains_suivis: trainsSuivis, maj_le: new Date().toISOString() })
    .eq("id", id)
    .select(COLONNES_COMPTE)
    .maybeSingle();
  verifier(error);
  return data ? versCompte(data as LigneCompte) : null;
}

/** Supprime le compte, ses annonces et ses accords (cascade). */
export async function supprimerCompte(id: string): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const m = memoire();
    m.comptes.delete(id);
    for (const [k, a] of Array.from(m.annonces)) if (a.compteId === id) m.annonces.delete(k);
    for (const [k, a] of Array.from(m.accords)) if (a.compteId === id || !m.annonces.has(a.annonceId)) m.accords.delete(k);
    return;
  }
  const { error } = await sb.from("covoit_comptes").delete().eq("id", id);
  verifier(error);
}

/** Tous les profils complets : une communauté de village, quelques centaines au plus. */
export async function comptesComplets(): Promise<Compte[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return Array.from(memoire().comptes.values()).filter((c) => c.complet);
  const { data, error } = await sb.from("covoit_comptes").select(COLONNES_COMPTE).eq("complet", true).limit(2000);
  verifier(error);
  return (data as LigneCompte[]).map(versCompte);
}

export async function comptesParIds(ids: string[]): Promise<Map<string, Compte>> {
  const uniques = Array.from(new Set(ids));
  const sortie = new Map<string, Compte>();
  if (!uniques.length) return sortie;
  const sb = getSupabaseAdmin();
  if (!sb) {
    for (const id of uniques) {
      const c = memoire().comptes.get(id);
      if (c) sortie.set(id, c);
    }
    return sortie;
  }
  const { data, error } = await sb.from("covoit_comptes").select(COLONNES_COMPTE).in("id", uniques);
  verifier(error);
  for (const l of data as LigneCompte[]) sortie.set(l.id, versCompte(l));
  return sortie;
}

// ── Codes de connexion ────────────────────────────────────────────────────

export async function lireCode(email: string): Promise<EtatCode | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return memoire().codes.get(email) ?? null;
  const { data, error } = await sb.from("covoit_codes").select("*").eq("email", email).maybeSingle();
  verifier(error);
  if (!data) return null;
  const t = (v: string | null) => (v ? Date.parse(v) : null);
  return {
    codeHash: data.code_hash, codeExpire: t(data.code_expire), essais: data.essais ?? 0, dernierEnvoi: t(data.dernier_envoi),
    envoisJour: data.envois_jour ?? 0, jourEnvois: data.jour_envois,
  };
}

export async function ecrireCode(email: string, e: EtatCode): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    memoire().codes.set(email, e);
    return;
  }
  const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
  const { error } = await sb.from("covoit_codes").upsert({
    email, code_hash: e.codeHash, code_expire: iso(e.codeExpire), essais: e.essais, dernier_envoi: iso(e.dernierEnvoi),
    envois_jour: e.envoisJour, jour_envois: e.jourEnvois,
  });
  verifier(error);
}

export type { EtatCode };

// ── Annonces et accords ───────────────────────────────────────────────────

type LigneAnnonce = { id: string; compte_id: string; sorte: Annonce["sorte"]; jour: string; train_id: string; places: number | null; depart: string | null; adresse: string | null; annulee: boolean; cree_le: string };
const versAnnonce = (l: LigneAnnonce): Annonce => ({
  id: l.id, compteId: l.compte_id, sorte: l.sorte, jour: l.jour, trainId: l.train_id, places: l.places, depart: l.depart, adresse: l.adresse,
  annulee: l.annulee, creeLe: l.cree_le,
});
type LigneAccord = { id: string; annonce_id: string; compte_id: string; statut: StatutAccord; cree_le: string };
const versAccord = (l: LigneAccord): Accord => ({ id: l.id, annonceId: l.annonce_id, compteId: l.compte_id, statut: l.statut, creeLe: l.cree_le });

/** Annonces NON annulées entre deux jours inclus. */
export async function annoncesEntre(du: string, au: string): Promise<Annonce[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return Array.from(memoire().annonces.values()).filter((a) => !a.annulee && a.jour >= du && a.jour <= au);
  const { data, error } = await sb.from("covoit_annonces").select("*").eq("annulee", false).gte("jour", du).lte("jour", au).order("cree_le").limit(2000);
  verifier(error);
  return (data as LigneAnnonce[]).map(versAnnonce);
}

export async function lireAnnonce(id: string): Promise<Annonce | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return memoire().annonces.get(id) ?? null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await sb.from("covoit_annonces").select("*").eq("id", id).maybeSingle();
  verifier(error);
  return data ? versAnnonce(data as LigneAnnonce) : null;
}

export async function creerAnnonce(compteId: string, s: SaisieAnnonce): Promise<Annonce> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const a: Annonce = { id: crypto.randomUUID(), compteId, ...s, annulee: false, creeLe: new Date().toISOString() };
    memoire().annonces.set(a.id, a);
    return a;
  }
  const { data, error } = await sb
    .from("covoit_annonces")
    .insert({ compte_id: compteId, sorte: s.sorte, jour: s.jour, train_id: s.trainId, places: s.places, depart: s.depart, adresse: s.adresse })
    .select("*")
    .single();
  verifier(error);
  return versAnnonce(data as LigneAnnonce);
}

/** Annule une annonce DE CE COMPTE (la garde de propriété est dans la requête). */
export async function annulerAnnonce(id: string, compteId: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const a = memoire().annonces.get(id);
    if (!a || a.compteId !== compteId) return false;
    memoire().annonces.set(id, { ...a, annulee: true });
    return true;
  }
  const { data, error } = await sb.from("covoit_annonces").update({ annulee: true }).eq("id", id).eq("compte_id", compteId).select("id");
  verifier(error);
  return (data ?? []).length > 0;
}

/** Modifie une offre DE CE COMPTE (places, heure, lieu) ; la garde de propriété est dans la requête. */
export async function modifierAnnonce(id: string, compteId: string, m: { places: number; depart: string; adresse: string }): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const a = memoire().annonces.get(id);
    if (!a || a.compteId !== compteId || a.annulee) return false;
    memoire().annonces.set(id, { ...a, ...m });
    return true;
  }
  const { data, error } = await sb
    .from("covoit_annonces")
    .update({ places: m.places, depart: m.depart, adresse: m.adresse })
    .eq("id", id)
    .eq("compte_id", compteId)
    .eq("annulee", false)
    .select("id");
  verifier(error);
  return (data ?? []).length > 0;
}

export async function nbAnnoncesActives(compteId: string, depuis: string): Promise<number> {
  const sb = getSupabaseAdmin();
  if (!sb) return Array.from(memoire().annonces.values()).filter((a) => a.compteId === compteId && !a.annulee && a.jour >= depuis).length;
  const { count, error } = await sb.from("covoit_annonces").select("id", { count: "exact", head: true }).eq("compte_id", compteId).eq("annulee", false).gte("jour", depuis);
  verifier(error);
  return count ?? 0;
}

export async function accordsDe(annonceIds: string[]): Promise<Accord[]> {
  if (!annonceIds.length) return [];
  const sb = getSupabaseAdmin();
  if (!sb) {
    const ids = new Set(annonceIds);
    return Array.from(memoire().accords.values()).filter((a) => ids.has(a.annonceId));
  }
  const sortie: Accord[] = [];
  for (let i = 0; i < annonceIds.length; i += 200) {
    const { data, error } = await sb.from("covoit_accords").select("id, annonce_id, compte_id, statut, cree_le").in("annonce_id", annonceIds.slice(i, i + 200));
    verifier(error);
    sortie.push(...(data as LigneAccord[]).map(versAccord));
  }
  return sortie;
}

export async function lireAccord(id: string): Promise<Accord | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return memoire().accords.get(id) ?? null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await sb.from("covoit_accords").select("id, annonce_id, compte_id, statut, cree_le").eq("id", id).maybeSingle();
  verifier(error);
  return data ? versAccord(data as LigneAccord) : null;
}

/** Demande (ou redemande, après une annulation ou un refus) : un accord par (annonce, compte). */
export async function demanderAccord(annonceId: string, compteId: string): Promise<Accord> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const m = memoire();
    const existant = Array.from(m.accords.values()).find((a) => a.annonceId === annonceId && a.compteId === compteId);
    const a: Accord = existant ? { ...existant, statut: "envoyee" } : { id: crypto.randomUUID(), annonceId, compteId, statut: "envoyee", creeLe: new Date().toISOString() };
    m.accords.set(a.id, a);
    return a;
  }
  const { data, error } = await sb
    .from("covoit_accords")
    .upsert({ annonce_id: annonceId, compte_id: compteId, statut: "envoyee", maj_le: new Date().toISOString() }, { onConflict: "annonce_id,compte_id" })
    .select("id, annonce_id, compte_id, statut, cree_le")
    .single();
  verifier(error);
  return versAccord(data as LigneAccord);
}

/** Change le statut si l'accord est encore dans l'état attendu (écriture conditionnelle). */
export async function changerStatut(id: string, attendu: StatutAccord[], statut: StatutAccord): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const a = memoire().accords.get(id);
    if (!a || !attendu.includes(a.statut)) return false;
    memoire().accords.set(id, { ...a, statut });
    return true;
  }
  const { data, error } = await sb.from("covoit_accords").update({ statut, maj_le: new Date().toISOString() }).eq("id", id).in("statut", attendu).select("id");
  verifier(error);
  return (data ?? []).length > 0;
}

/** Accords où ce compte est l'autre partie, sur des annonces données. */
export async function accordsDuCompte(compteId: string): Promise<Accord[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return Array.from(memoire().accords.values()).filter((a) => a.compteId === compteId);
  const { data, error } = await sb.from("covoit_accords").select("id, annonce_id, compte_id, statut, cree_le").eq("compte_id", compteId).limit(500);
  verifier(error);
  return (data as LigneAccord[]).map(versAccord);
}

// ── Changements d'horaire annoncés ────────────────────────────────────────

export async function changementAnnonce(signature: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) return memoire().changements.has(signature);
  const { data, error } = await sb.from("covoit_changements_annonces").select("signature").eq("signature", signature).maybeSingle();
  verifier(error);
  return !!data;
}

/** Vrai si CETTE instance a marqué le changement (l'autre, concurrente, est refusée par la clé primaire). */
export async function marquerChangement(signature: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    if (memoire().changements.has(signature)) return false;
    memoire().changements.add(signature);
    return true;
  }
  const { error } = await sb.from("covoit_changements_annonces").insert({ signature });
  if (error?.code === "23505") return false;
  verifier(error);
  return true;
}

export async function noterDestinataires(signature: string, n: number): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  await sb.from("covoit_changements_annonces").update({ destinataires: n }).eq("signature", signature);
}
