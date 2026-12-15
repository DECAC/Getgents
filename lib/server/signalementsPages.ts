import { createHmac, randomUUID } from "crypto";
import {
  CONSERVATION_JOURS,
  EMPREINTE_IP_HEURES,
  PAR_LECTEUR_HEURE,
  PAR_PAGE_JOUR,
  estStatut,
  type SaisieSignalement,
  type Signalement,
  type StatutSignalement,
} from "@/lib/signalements";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { lirePage } from "@/lib/server/pages";

/**
 * Signalements des lecteurs d'une page (migration 047). Table absente :
 * réglage coupé partout, la fiche le dit, l'envoi répond « indisponible ».
 */

const tableAbsente = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? ""));

const HEURE_MS = 3_600_000;

interface Ligne extends Signalement {
  jeton: string | null;
  empreinte: string;
  empreinteIp: string | null;
}
interface Memoire {
  reglages: Map<string, boolean>;
  signalements: Map<string, Ligne>;
}
const memoire = (): Memoire => {
  const g = globalThis as unknown as { __signalementsPages?: Memoire };
  return (g.__signalementsPages ??= { reglages: new Map(), signalements: new Map() });
};

/** Sel de l'empreinte d'IP, dérivé de SECRET_BOX_KEY (déjà requise en production). */
export function selSignalements(): string {
  const base = process.env.SECRET_BOX_KEY;
  if (base) return createHmac("sha256", base).update("getgents:signalements-ip").digest("hex");
  return "sel-signalements-developpement";
}

export type Lecture<T> = { ok: true; valeur: T } | { ok: false; raison: "introuvable" | "migration_manquante" };

/** Réglage pour le LECTEUR (l'appelant a résolu le lien). Erreur ou table absente : coupé. */
export async function signalementsActifs(pageId: string | null): Promise<boolean> {
  if (!pageId) return false;
  const sb = getSupabaseAdmin();
  if (!sb) return memoire().reglages.get(pageId) ?? false;
  const { data, error } = await sb.from("pages_signalements_reglage").select("actif").eq("page_id", pageId).maybeSingle();
  return !error && !!data?.actif;
}

/** Réglage pour l'AUTEUR, qui doit savoir si la migration manque. */
export async function lireReglageSignalements(ownerId: string, pageId: string): Promise<Lecture<boolean>> {
  if (!(await lirePage(ownerId, pageId))) return { ok: false, raison: "introuvable" };
  const sb = getSupabaseAdmin();
  if (!sb) return { ok: true, valeur: memoire().reglages.get(pageId) ?? false };
  const { data, error } = await sb.from("pages_signalements_reglage").select("actif").eq("page_id", pageId).maybeSingle();
  if (tableAbsente(error)) return { ok: false, raison: "migration_manquante" };
  if (error) throw new Error(error.message);
  return { ok: true, valeur: !!data?.actif };
}

export async function definirReglageSignalements(ownerId: string, pageId: string, actif: boolean): Promise<"ok" | "introuvable" | "migration_manquante"> {
  if (!(await lirePage(ownerId, pageId))) return "introuvable";
  const sb = getSupabaseAdmin();
  if (!sb) {
    memoire().reglages.set(pageId, actif);
    return "ok";
  }
  const { error } = await sb.from("pages_signalements_reglage").upsert({ page_id: pageId, actif, updated_at: new Date().toISOString() });
  if (tableAbsente(error)) return "migration_manquante";
  if (error) throw new Error(error.message);
  return "ok";
}

export type ResultatEnvoi =
  | { ok: true; id: string; dejaAujourdhui: number }
  | { ok: false; refus: "doublon" | "debit_lecteur" | "plafond_page" | "migration_manquante" };

/**
 * Enregistre un signalement, après les gardes de débit lues DANS LA TABLE
 * (valables d'une instance à l'autre). `dejaAujourdhui` = signalements de la
 * page sur 24 h AVANT celui-ci (pour décider de l'e-mail).
 */
export async function enregistrerSignalement(
  pageId: string,
  jeton: string | null,
  saisie: SaisieSignalement,
  empreinte: string,
  empreinteIp: string | null,
  maintenant = Date.now()
): Promise<ResultatEnvoi> {
  const depuisHeure = new Date(maintenant - HEURE_MS).toISOString();
  const depuisJour = new Date(maintenant - 24 * HEURE_MS).toISOString();
  const sb = getSupabaseAdmin();
  if (!sb) {
    const m = memoire();
    const dePage = Array.from(m.signalements.values()).filter((s) => s.pageId === pageId);
    if (dePage.some((s) => s.empreinte === empreinte)) return { ok: false, refus: "doublon" };
    const jour = dePage.filter((s) => s.createdAt >= depuisJour).length;
    if (jour >= PAR_PAGE_JOUR) return { ok: false, refus: "plafond_page" };
    if (empreinteIp && dePage.filter((s) => s.empreinteIp === empreinteIp && s.createdAt >= depuisHeure).length >= PAR_LECTEUR_HEURE)
      return { ok: false, refus: "debit_lecteur" };
    const id = randomUUID();
    m.signalements.set(id, { id, pageId, jeton, ...saisie, statut: "nouveau", empreinte, empreinteIp, createdAt: new Date(maintenant).toISOString(), vueAt: null });
    return { ok: true, id, dejaAujourdhui: jour };
  }

  const jour = await sb.from("pages_signalements").select("id", { count: "exact", head: true }).eq("page_id", pageId).gte("created_at", depuisJour);
  if (tableAbsente(jour.error)) return { ok: false, refus: "migration_manquante" };
  if (jour.error) throw new Error(jour.error.message);
  if ((jour.count ?? 0) >= PAR_PAGE_JOUR) return { ok: false, refus: "plafond_page" };
  if (empreinteIp) {
    const lecteur = await sb
      .from("pages_signalements")
      .select("id", { count: "exact", head: true })
      .eq("page_id", pageId)
      .eq("empreinte_ip", empreinteIp)
      .gte("created_at", depuisHeure);
    if (lecteur.error) throw new Error(lecteur.error.message);
    if ((lecteur.count ?? 0) >= PAR_LECTEUR_HEURE) return { ok: false, refus: "debit_lecteur" };
  }
  const { data, error } = await sb
    .from("pages_signalements")
    .insert({ page_id: pageId, jeton, titre: saisie.titre, description: saisie.description, source: saisie.source, empreinte, empreinte_ip: empreinteIp })
    .select("id")
    .single();
  if (tableAbsente(error)) return { ok: false, refus: "migration_manquante" };
  if (error && (error.code === "23505" || /duplicate key/i.test(error.message))) return { ok: false, refus: "doublon" };
  if (error || !data) throw new Error(error?.message ?? "insertion sans retour");
  return { ok: true, id: String(data.id), dejaAujourdhui: jour.count ?? 0 };
}

const versSignalement = (r: Record<string, unknown>): Signalement => ({
  id: String(r.id),
  pageId: String(r.page_id),
  titre: String(r.titre),
  description: String(r.description),
  source: r.source == null ? null : String(r.source),
  statut: estStatut(r.statut) ? r.statut : "nouveau",
  createdAt: String(r.created_at),
  vueAt: r.vue_at == null ? null : String(r.vue_at),
});

export interface FiltreSignalements {
  depuis?: string;
  statut?: StatutSignalement;
  limite?: number;
}

/** Signalements d'une page de l'auteur, du plus récent au plus ancien (200 au plus). */
export async function signalementsDeLaPage(ownerId: string, pageId: string, f: FiltreSignalements = {}): Promise<Lecture<Signalement[]>> {
  if (!(await lirePage(ownerId, pageId))) return { ok: false, raison: "introuvable" };
  const limite = Math.max(1, Math.min(f.limite ?? 200, 200));
  const sb = getSupabaseAdmin();
  if (!sb) {
    const liste = Array.from(memoire().signalements.values())
      .filter((s) => s.pageId === pageId && (!f.depuis || s.createdAt >= f.depuis) && (!f.statut || s.statut === f.statut))
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
      .slice(0, limite)
      .map(({ jeton: _j, empreinte: _e, empreinteIp: _i, ...s }) => s);
    return { ok: true, valeur: liste };
  }
  let q = sb
    .from("pages_signalements")
    .select("id, page_id, titre, description, source, statut, created_at, vue_at")
    .eq("page_id", pageId)
    .order("created_at", { ascending: false })
    .limit(limite);
  if (f.depuis) q = q.gte("created_at", f.depuis);
  if (f.statut) q = q.eq("statut", f.statut);
  const { data, error } = await q;
  if (tableAbsente(error)) return { ok: false, raison: "migration_manquante" };
  if (error) throw new Error(error.message);
  return { ok: true, valeur: (data ?? []).map((r) => versSignalement(r as Record<string, unknown>)) };
}

/** Classe un signalement d'une page DE CE COMPTE. Faux s'il est introuvable (ou pas à lui). */
export async function classerSignalement(ownerId: string, pageId: string, id: string, statut: StatutSignalement): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await lirePage(ownerId, pageId))) return false;
  const sb = getSupabaseAdmin();
  if (!sb) {
    const s = memoire().signalements.get(id);
    if (!s || s.pageId !== pageId) return false;
    s.statut = statut;
    return true;
  }
  const { data, error } = await sb.from("pages_signalements").update({ statut }).eq("id", id).eq("page_id", pageId).select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

/** L'auteur a ouvert la liste : les signalements nouveaux deviennent « vus ». */
export async function marquerSignalementsVus(ownerId: string, pageId: string): Promise<void> {
  if (!(await lirePage(ownerId, pageId))) return;
  const maintenant = new Date().toISOString();
  const sb = getSupabaseAdmin();
  if (!sb) {
    for (const s of memoire().signalements.values()) if (s.pageId === pageId && !s.vueAt) s.vueAt = maintenant;
    return;
  }
  await sb.from("pages_signalements").update({ vue_at: maintenant }).eq("page_id", pageId).is("vue_at", null);
}

/** Tâche horaire : empreintes d'IP effacées après 48 h, signalements après 12 mois. */
export async function purgerSignalements(maintenant = Date.now()): Promise<void> {
  const ip = new Date(maintenant - EMPREINTE_IP_HEURES * HEURE_MS).toISOString();
  const vieux = new Date(maintenant - CONSERVATION_JOURS * 24 * HEURE_MS).toISOString();
  const sb = getSupabaseAdmin();
  if (!sb) {
    for (const [id, s] of memoire().signalements) {
      if (s.createdAt < vieux) memoire().signalements.delete(id);
      else if (s.createdAt < ip) s.empreinteIp = null;
    }
    return;
  }
  const a = await sb.from("pages_signalements").update({ empreinte_ip: null }).lt("created_at", ip).not("empreinte_ip", "is", null);
  if (a.error && !tableAbsente(a.error)) throw new Error(a.error.message);
  const b = await sb.from("pages_signalements").delete().lt("created_at", vieux);
  if (b.error && !tableAbsente(b.error)) throw new Error(b.error.message);
}
