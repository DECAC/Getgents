import { getSupabaseAdmin } from "@/lib/server/supabase";
import { lirePage } from "@/lib/server/pages";

/**
 * Instructions de l'assistant d'une page (migration 046) : un texte par
 * page, lu avec la page pour tous les destinataires, jamais montré au
 * lecteur. Table absente : aucune instruction, rien ne casse.
 */

export interface InstructionsPage {
  texte: string;
  source: string | null;
  updatedAt: string;
}

const tableAbsente = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? ""));

const memoire = (): Map<string, InstructionsPage> => {
  const g = globalThis as unknown as { __instructionsPages?: Map<string, InstructionsPage> };
  return (g.__instructionsPages ??= new Map());
};

/** Pour l'assistant (sans contrôle de propriété : l'appelant a déjà résolu le lien). */
export async function instructionsDeLaPage(pageId: string | null): Promise<InstructionsPage | null> {
  if (!pageId) return null;
  const sb = getSupabaseAdmin();
  if (!sb) return memoire().get(pageId) ?? null;
  const { data, error } = await sb.from("pages_instructions").select("texte, source, updated_at").eq("page_id", pageId).maybeSingle();
  if (tableAbsente(error)) return null;
  if (error) throw new Error(error.message);
  return data ? { texte: data.texte, source: data.source, updatedAt: data.updated_at } : null;
}

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; raison: "introuvable" | "migration_manquante" };

/** Pour l'auteur : la page doit être à lui. */
export async function lireInstructions(ownerId: string, pageId: string): Promise<Resultat<InstructionsPage | null>> {
  if (!(await lirePage(ownerId, pageId))) return { ok: false, raison: "introuvable" };
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from("pages_instructions").select("page_id", { head: true, count: "exact" }).eq("page_id", pageId);
    if (tableAbsente(error)) return { ok: false, raison: "migration_manquante" };
  }
  return { ok: true, valeur: await instructionsDeLaPage(pageId) };
}

/** Enregistre (texte vide : retire) les instructions d'une page de ce compte. */
export async function enregistrerInstructions(
  ownerId: string,
  pageId: string,
  i: { texte: string; source: string | null }
): Promise<Resultat<InstructionsPage | null>> {
  if (!(await lirePage(ownerId, pageId))) return { ok: false, raison: "introuvable" };
  const maintenant = new Date().toISOString();
  const sb = getSupabaseAdmin();
  if (!sb) {
    if (!i.texte) {
      memoire().delete(pageId);
      return { ok: true, valeur: null };
    }
    const v = { texte: i.texte, source: i.source, updatedAt: maintenant };
    memoire().set(pageId, v);
    return { ok: true, valeur: v };
  }
  if (!i.texte) {
    const { error } = await sb.from("pages_instructions").delete().eq("page_id", pageId);
    if (tableAbsente(error)) return { ok: false, raison: "migration_manquante" };
    if (error) throw new Error(error.message);
    return { ok: true, valeur: null };
  }
  const { data, error } = await sb
    .from("pages_instructions")
    .upsert({ page_id: pageId, texte: i.texte, source: i.source, updated_at: maintenant }, { onConflict: "page_id" })
    .select("texte, source, updated_at")
    .single();
  if (tableAbsente(error)) return { ok: false, raison: "migration_manquante" };
  if (error) throw new Error(error.message);
  return { ok: true, valeur: { texte: data.texte, source: data.source, updatedAt: data.updated_at } };
}
