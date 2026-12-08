/**
 * Instructions de l'assistant d'une page (08/12) — module PUR (testable).
 *
 * L'auteur oriente l'assistant (ton, sujets à éviter, à qui renvoyer) et lui
 * donne de quoi répondre au-delà de la page (CV complet, FAQ…). Un seul
 * texte par page, invisible pour le lecteur ; les règles fixes de
 * l'assistant passent AVANT (rien d'inventé, pas de sujet hors page).
 */

/**
 * Au plus ~5 000 jetons relus à CHAQUE question : avec Haiku, environ
 * 0,0005 $ de plus par question. Au-delà, il faut résumer.
 */
export const INSTRUCTIONS_MAX = 20_000;
export const SOURCE_MAX = 200;

/** Formats qu'on sait convertir en texte dans le navigateur (`extractDocumentText`). */
export const FORMATS_INSTRUCTIONS = ".pdf,.docx,.txt,.md,.markdown,.csv,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type ValidationInstructions = { ok: true; texte: string; source: string | null } | { ok: false; erreur: string };

/** Texte vide = instructions retirées. */
export function validerInstructions(corps: unknown): ValidationInstructions {
  const c = (corps && typeof corps === "object" ? corps : {}) as Record<string, unknown>;
  const texte = typeof c.texte === "string" ? c.texte.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim() : null;
  if (texte === null) return { ok: false, erreur: "Texte attendu." };
  if (texte.length > INSTRUCTIONS_MAX)
    return { ok: false, erreur: `${INSTRUCTIONS_MAX.toLocaleString("fr-FR")} caractères au plus : résumez, ou gardez l'essentiel.` };
  const source = typeof c.source === "string" && c.source.trim() ? c.source.trim().slice(0, SOURCE_MAX) : null;
  return { ok: true, texte, source: texte ? source : null };
}

/** Le texte d'un fichier importé, prêt pour le champ : espaces nettoyés, coupé au plafond. */
export function texteImporte(brut: string): { texte: string; coupe: boolean } {
  const propre = brut
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return propre.length > INSTRUCTIONS_MAX ? { texte: propre.slice(0, INSTRUCTIONS_MAX), coupe: true } : { texte: propre, coupe: false };
}
