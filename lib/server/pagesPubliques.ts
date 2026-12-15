import { marked } from "marked";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { lirePage, pagePourLien, type Page } from "@/lib/server/pages";
import { protectionActive } from "@/lib/server/accesPartage";
import { contenuAvecFichiers } from "@/lib/server/fichiersPages";
import { capturerApercuPublic, lireTexteRendu } from "@/lib/server/captureApercu";
import { CSP_ARTEFACT, documentArtefact } from "@/lib/documentArtefact";
import {
  MESSAGE_ADRESSE,
  editeurValide,
  normaliserTexte,
  pagesPubliquesOuvertes,
  problemeAdresse,
  texteStatique,
  type PublicationPage,
} from "@/lib/pagePublique";

/**
 * Pages PUBLIQUES (`/p/<adresse>`, migration 048). Coupées par défaut à deux
 * niveaux : `PAGES_PUBLIQUES=1` pour la plateforme, une publication explicite
 * pour la page. Table absente : rien n'est public, la fiche dit « migration ».
 */

const tableAbsente = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache|could not find the table/i.test(e.message ?? ""));

const journal = (event: string, extra: Record<string, unknown> = {}) => console.log(JSON.stringify({ tag: "getgents:page-publique", event, ...extra }));

/** La plateforme sert-elle des pages publiques ? Lu à l'exécution : retirer la variable ferme tout, sans redéploiement de code. */
export const plateformeOuverte = () => pagesPubliquesOuvertes(process.env.PAGES_PUBLIQUES);

interface Ligne {
  pageId: string;
  ownerId: string;
  adresse: string;
  editeur: string;
  actif: boolean;
  publieeLe: string | null;
  depublieeLe: string | null;
  texte: string;
  versionTexte: number | null;
  texteRendu: boolean;
}
const memoire = (): Map<string, Ligne> => {
  const g = globalThis as unknown as { __pagesPubliques?: Map<string, Ligne> };
  return (g.__pagesPubliques ??= new Map());
};

const COLONNES = "page_id, owner_id, adresse, editeur, actif, publiee_at, depubliee_at, texte, texte_version, texte_rendu";
type LigneSql = {
  page_id: string;
  owner_id: string;
  adresse: string;
  editeur: string;
  actif: boolean;
  publiee_at: string | null;
  depubliee_at: string | null;
  texte: string;
  texte_version: number | null;
  texte_rendu: boolean;
};
const depuisSql = (d: LigneSql): Ligne => ({
  pageId: d.page_id,
  ownerId: d.owner_id,
  adresse: d.adresse,
  editeur: d.editeur,
  actif: d.actif === true,
  publieeLe: d.publiee_at,
  depublieeLe: d.depubliee_at,
  texte: d.texte ?? "",
  versionTexte: d.texte_version,
  texteRendu: d.texte_rendu === true,
});
const versPublication = (l: Ligne): PublicationPage => ({
  adresse: l.adresse,
  editeur: l.editeur,
  actif: l.actif,
  publieeLe: l.publieeLe,
  depublieeLe: l.depublieeLe,
  versionTexte: l.versionTexte,
  texteRendu: l.texteRendu,
});

async function ligneDeLaPage(pageId: string): Promise<{ ok: true; ligne: Ligne | null } | { ok: false }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { ok: true, ligne: memoire().get(pageId) ?? null };
  const { data, error } = await sb.from("pages_publiques").select(COLONNES).eq("page_id", pageId).maybeSingle();
  if (tableAbsente(error)) return { ok: false };
  if (error) throw new Error(error.message);
  return { ok: true, ligne: data ? depuisSql(data as LigneSql) : null };
}

async function ecrire(l: Ligne): Promise<"ok" | "adresse_prise" | "migration_manquante"> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    const prise = Array.from(memoire().values()).some((x) => x.adresse === l.adresse && x.pageId !== l.pageId);
    if (prise) return "adresse_prise";
    memoire().set(l.pageId, l);
    return "ok";
  }
  const { error } = await sb.from("pages_publiques").upsert({
    page_id: l.pageId,
    owner_id: l.ownerId,
    adresse: l.adresse,
    editeur: l.editeur,
    actif: l.actif,
    publiee_at: l.publieeLe,
    depubliee_at: l.depublieeLe,
    texte: l.texte,
    texte_version: l.versionTexte,
    texte_rendu: l.texteRendu,
    updated_at: new Date().toISOString(),
  });
  if (tableAbsente(error)) return "migration_manquante";
  if (error?.code === "23505") return "adresse_prise";
  if (error) throw new Error(error.message);
  return "ok";
}

/**
 * Texte indexable de la version COURANTE : rendu réel d'abord (Chromium,
 * ~2 à 10 s), sinon lecture statique du code. Jamais d'échec : au pire, un
 * texte vide (la page reste servie, seul le référencement en pâtit).
 */
export async function calculerTexte(page: Page): Promise<{ texte: string; rendu: boolean }> {
  const html = documentArtefact(await contenuAvecFichiers(page.id, page.contenu), page.format, page.titre, (md) => marked.parse(md, { async: false }) as string);
  const debut = Date.now();
  const r = await lireTexteRendu(html, CSP_ARTEFACT).catch(() => null);
  journal(r?.ok ? "texte_rendu" : "texte_statique", { duree: Date.now() - debut, ...(r && !r.ok ? { raison: r.raison, detail: r.detail } : {}) });
  if (r?.ok) return { texte: normaliserTexte(r.texte), rendu: true };
  return { texte: texteStatique(page.contenu, page.format), rendu: false };
}

/* ---------- Image d'aperçu (og:image) ----------
 * Rangée par VERSION dans le seau privé `pages-apercus` (migration 039, déjà
 * là) : `<page>/public-v<n>-element.png` (élément désigné par la page) ou
 * `-haut.png` (haut de la page). Une nouvelle version n'a pas d'image tant
 * que la tâche horaire (ou « Recalculer ») ne l'a pas faite : la vignette
 * montre alors le titre seul — jamais une carte périmée.
 */
const SEAU_APERCUS = "pages-apercus";
const cheminImage = (pageId: string, version: number, element: boolean) => `${pageId}/public-v${version}-${element ? "element" : "haut"}.png`;
const imagesMemoire = (): Map<string, Buffer> => {
  const g = globalThis as unknown as { __imagesPubliques?: Map<string, Buffer> };
  return (g.__imagesPubliques ??= new Map());
};

/** Capture et range l'image de la version courante. Ne lève jamais : un échec laisse la vignette sans image. */
export async function calculerImage(page: Page): Promise<boolean> {
  try {
    const html = documentArtefact(await contenuAvecFichiers(page.id, page.contenu), page.format, page.titre, (md) => marked.parse(md, { async: false }) as string);
    const debut = Date.now();
    const r = await capturerApercuPublic(html, CSP_ARTEFACT);
    journal(r.ok ? "image_faite" : "image_echouee", { duree: Date.now() - debut, ...(r.ok ? { element: r.element, octets: r.png.length } : { raison: r.raison, detail: r.detail }) });
    if (!r.ok) return false;
    const chemin = cheminImage(page.id, page.version, r.element);
    const sb = getSupabaseAdmin();
    if (!sb) {
      imagesMemoire().set(chemin, r.png);
      return true;
    }
    const { error } = await sb.storage.from(SEAU_APERCUS).upload(chemin, r.png, { contentType: "image/png", upsert: true });
    if (error) {
      journal("image_rangement_echoue", { detail: error.message });
      return false;
    }
    // Les images des versions précédentes ne servent plus.
    const { data } = await sb.storage.from(SEAU_APERCUS).list(page.id);
    const vieilles = (data ?? []).map((f) => f.name).filter((n) => n.startsWith("public-v") && !n.startsWith(`public-v${page.version}-`));
    if (vieilles.length) await sb.storage.from(SEAU_APERCUS).remove(vieilles.map((n) => `${page.id}/${n}`));
    return true;
  } catch (e) {
    journal("image_echouee", { raison: "erreur", detail: (e as Error).message.slice(0, 200) });
    return false;
  }
}

/** L'image rangée pour cette version, ou null. */
export async function imagePublique(pageId: string, version: number): Promise<{ png: Buffer; element: boolean } | null> {
  const sb = getSupabaseAdmin();
  for (const element of [true, false]) {
    const chemin = cheminImage(pageId, version, element);
    if (!sb) {
      const png = imagesMemoire().get(chemin);
      if (png) return { png, element };
      continue;
    }
    const { data } = await sb.storage.from(SEAU_APERCUS).download(chemin);
    if (data) return { png: Buffer.from(await data.arrayBuffer()), element };
  }
  return null;
}

export type LecturePublication = { ok: true; publication: PublicationPage | null; plateforme: boolean } | { ok: false; raison: "introuvable" | "migration_manquante" };

export async function lirePublication(ownerId: string, pageId: string): Promise<LecturePublication> {
  if (!(await lirePage(ownerId, pageId))) return { ok: false, raison: "introuvable" };
  const r = await ligneDeLaPage(pageId);
  if (!r.ok) return { ok: false, raison: "migration_manquante" };
  return { ok: true, publication: r.ligne ? versPublication(r.ligne) : null, plateforme: plateformeOuverte() };
}

export type ResultatPublication =
  | { ok: true; publication: PublicationPage }
  | { ok: false; raison: "introuvable" | "plateforme_fermee" | "protegee" | "adresse_prise" | "migration_manquante"; message: string }
  | { ok: false; raison: "saisie"; message: string };

const MESSAGES = {
  introuvable: "Page introuvable.",
  plateforme_fermee: "Les pages publiques ne sont pas ouvertes sur Getgents pour l'instant.",
  protegee: "Cette page est protégée par code : une page publique ne peut pas l'être. Coupez la protection d'abord.",
  adresse_prise: "Cette adresse est déjà prise : choisissez-en une autre.",
  migration_manquante: "Les pages publiques ne sont pas encore installées (migration 048).",
} as const;
const refus = (raison: keyof typeof MESSAGES): ResultatPublication => ({ ok: false, raison, message: MESSAGES[raison] });

/**
 * Publie (ou republie) une page de ce compte à `/p/<adresse>`. Le texte
 * indexable est calculé ICI, avant de rendre la main : la page est lisible
 * par les moteurs dès sa publication.
 */
export async function publierPage(ownerId: string, pageId: string, saisie: { adresse: unknown; editeur: unknown }, maintenant = Date.now()): Promise<ResultatPublication> {
  if (!plateformeOuverte()) return refus("plateforme_fermee");
  const page = await lirePage(ownerId, pageId);
  if (!page) return refus("introuvable");
  const adresse = typeof saisie.adresse === "string" ? saisie.adresse.trim().toLowerCase() : "";
  const p = problemeAdresse(adresse);
  if (p) return { ok: false, raison: "saisie", message: MESSAGE_ADRESSE[p] };
  const e = editeurValide(saisie.editeur);
  if (!e.ok) return { ok: false, raison: "saisie", message: e.message };
  // Erreur de lecture de la protection : on refuse (jamais publier une page peut-être protégée).
  if (await protectionActive(pageId).catch(() => true)) return refus("protegee");
  const avant = await ligneDeLaPage(pageId);
  if (!avant.ok) return refus("migration_manquante");

  // L'un après l'autre : deux Chromium à la fois doubleraient la mémoire de la fonction.
  const t = await calculerTexte(page);
  await calculerImage(page);
  const l: Ligne = {
    pageId,
    ownerId,
    adresse,
    editeur: e.editeur,
    actif: true,
    publieeLe: new Date(maintenant).toISOString(),
    depublieeLe: null,
    texte: t.texte,
    versionTexte: page.version,
    texteRendu: t.rendu,
  };
  const w = await ecrire(l);
  if (w !== "ok") return refus(w);
  journal("publiee", { rendu: t.rendu, longueur: t.texte.length, republication: !!avant.ligne });
  return { ok: true, publication: versPublication(l) };
}

/** Dépublie TOUT DE SUITE : /p/<adresse> répond 404 dès la requête suivante. L'adresse reste réservée à la page. */
export async function depublierPage(ownerId: string, pageId: string, maintenant = Date.now()): Promise<"ok" | "introuvable" | "migration_manquante"> {
  if (!(await lirePage(ownerId, pageId))) return "introuvable";
  const sb = getSupabaseAdmin();
  const quand = new Date(maintenant).toISOString();
  if (!sb) {
    const l = memoire().get(pageId);
    if (l) memoire().set(pageId, { ...l, actif: false, depublieeLe: quand });
    journal("depubliee");
    return "ok";
  }
  const { error } = await sb.from("pages_publiques").update({ actif: false, depubliee_at: quand, updated_at: quand }).eq("page_id", pageId).eq("owner_id", ownerId);
  if (tableAbsente(error)) return "migration_manquante";
  if (error) throw new Error(error.message);
  journal("depubliee");
  return "ok";
}

/** Recalcule le texte et l'image d'une page publiée dont la version a changé (ou sur demande : `force`). */
export async function actualiserTexte(ownerId: string, pageId: string, force = false): Promise<PublicationPage | null> {
  const page = await lirePage(ownerId, pageId);
  const r = await ligneDeLaPage(pageId);
  if (!page || !r.ok || !r.ligne) return null;
  if (r.ligne.versionTexte === page.version && !force) return versPublication(r.ligne);
  // L'un après l'autre : deux Chromium à la fois doubleraient la mémoire de la fonction.
  const t = await calculerTexte(page);
  await calculerImage(page);
  const l = { ...r.ligne, texte: t.texte, versionTexte: page.version, texteRendu: t.rendu };
  return (await ecrire(l)) === "ok" ? versPublication(l) : null;
}

export interface PagePublique {
  page: Page;
  adresse: string;
  editeur: string;
  texte: string;
  publieeLe: string | null;
}

/**
 * La page servie à `/p/<adresse>`, ou null — plateforme fermée, adresse
 * inconnue, dépubliée, page supprimée ou protégée par code, table absente,
 * erreur. Le doute ferme.
 */
export async function pagePubliqueParAdresse(adresse: string): Promise<PagePublique | null> {
  if (!plateformeOuverte() || problemeAdresse(adresse)) return null;
  let l: Ligne | null = null;
  const sb = getSupabaseAdmin();
  if (!sb) l = Array.from(memoire().values()).find((x) => x.adresse === adresse) ?? null;
  else {
    const { data, error } = await sb.from("pages_publiques").select(COLONNES).eq("adresse", adresse).eq("actif", true).maybeSingle();
    if (error) {
      if (!tableAbsente(error)) journal("lecture_echouee", { detail: error.message });
      return null;
    }
    l = data ? depuisSql(data as LigneSql) : null;
  }
  if (!l?.actif) return null;
  const page = await pagePourLien(l.pageId).catch(() => null);
  if (!page || page.ownerId !== l.ownerId) return null;
  if (await protectionActive(page.id).catch(() => true)) return null;
  return { page, adresse: l.adresse, editeur: l.editeur, texte: l.texte, publieeLe: l.publieeLe };
}

/** Pages publiées, pour le plan du site. Plateforme fermée ou erreur : aucune. */
export async function pagesPubliquesActives(max = 1000): Promise<{ adresse: string; modifieeLe: string | null }[]> {
  if (!plateformeOuverte()) return [];
  const sb = getSupabaseAdmin();
  if (!sb) return Array.from(memoire().values()).filter((l) => l.actif).map((l) => ({ adresse: l.adresse, modifieeLe: l.publieeLe }));
  const { data, error } = await sb.from("pages_publiques").select("adresse, publiee_at, pages(updated_at, supprimee_at)").eq("actif", true).limit(max);
  if (error) return [];
  return (data ?? []).flatMap((d) => {
    const p = (Array.isArray(d.pages) ? d.pages[0] : d.pages) as { updated_at: string; supprimee_at: string | null } | null;
    return p && !p.supprimee_at ? [{ adresse: d.adresse as string, modifieeLe: p.updated_at ?? (d.publiee_at as string | null) }] : [];
  });
}

/** Tâche horaire : texte des pages publiées dont la version a changé (3 par passage, Chromium est lent). */
export async function actualiserTextesPerimes(max = 3): Promise<number> {
  if (!plateformeOuverte()) return 0;
  const sb = getSupabaseAdmin();
  if (!sb) return 0;
  const { data, error } = await sb.from("pages_publiques").select("page_id, owner_id, texte_version, pages(version, supprimee_at)").eq("actif", true).limit(500);
  if (error) {
    if (!tableAbsente(error)) journal("tache_lecture_echouee", { detail: error.message });
    return 0;
  }
  let faites = 0;
  for (const l of data ?? []) {
    if (faites >= max) break;
    const p = (Array.isArray(l.pages) ? l.pages[0] : l.pages) as { version: number; supprimee_at: string | null } | null;
    if (!p || p.supprimee_at || p.version === l.texte_version) continue;
    if (await actualiserTexte(l.owner_id as string, l.page_id as string).catch(() => null)) faites++;
  }
  return faites;
}
