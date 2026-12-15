/**
 * Page PUBLIQUE et INDEXABLE (`/p/<adresse>`) : une page Getgents ouverte à
 * tous, sans lien privé, que les moteurs peuvent lire. Module PUR.
 *
 * Garde-fous (demande de l'éditeur, 15/12) :
 * - COUPÉE par défaut, à DEUX niveaux : la plateforme (`PAGES_PUBLIQUES`
 *   réglée à « 1 ») et la page (publication explicite par l'auteur) ;
 * - l'ÉDITEUR de la page est NOMMÉ sur la page (champ obligatoire : la
 *   plateforme n'en est que l'hébergeur), avec les mentions légales ;
 * - « Dépublier » vaut TOUT DE SUITE : la page répond 404 et sort du plan du
 *   site, le document n'est plus servi.
 * - jamais une page protégée par code (contradiction) ;
 * - les coordonnées repérées dans la page sont montrées AVANT publication.
 */

import { slugProbleme, toSlug } from "./slug";

/** Texte lisible par les moteurs : au-delà, il est coupé (le document reste entier). */
export const TEXTE_PUBLIC_MAX = 60_000;
export const EDITEUR_MAX = 120;
export const ADRESSE_PUBLIQUE_MAX = 48;

/** La plateforme accepte-t-elle des pages publiques ? Coupé sauf `PAGES_PUBLIQUES=1`. */
export const pagesPubliquesOuvertes = (valeur: string | undefined): boolean => valeur === "1";

export type ProblemeAdresse = "vide" | "format" | "trop-court" | "trop-long" | "reserve";

/** Adresse proposée à partir du titre. */
export const adresseDepuisTitre = (titre: string): string => toSlug(titre).slice(0, ADRESSE_PUBLIQUE_MAX).replace(/-+$/g, "");

/**
 * L'adresse de `/p/<adresse>`. Mêmes règles que celle d'un gent (minuscules,
 * chiffres, tirets), sans les réservations de la racine : `/p/` a son propre
 * espace de noms. Une adresse « admin » ou « contact » sous /p/ ne prend la
 * place de rien — mais on garde les mots qui feraient croire à une page
 * officielle de Getgents.
 */
export function problemeAdresse(adresse: string): ProblemeAdresse | null {
  if (adresse.length > ADRESSE_PUBLIQUE_MAX) return "trop-long";
  const p = slugProbleme(adresse);
  if (p === "reserve" && !OFFICIELS.has(adresse)) return null;
  if (OFFICIELS.has(adresse)) return "reserve";
  return p;
}
const OFFICIELS = new Set(["getgents", "getgents-pages", "officiel", "admin", "administration", "support", "aide", "contact", "mentions-legales", "cgu", "confidentialite", "securite", "connexion", "login"]);

export const MESSAGE_ADRESSE: Record<ProblemeAdresse, string> = {
  vide: "Choisissez une adresse.",
  format: "L'adresse ne peut contenir que des minuscules sans accent, des chiffres et des tirets.",
  "trop-court": "Adresse trop courte : 3 caractères au minimum.",
  "trop-long": `Adresse trop longue : ${ADRESSE_PUBLIQUE_MAX} caractères au maximum.`,
  reserve: "Cette adresse est réservée.",
};

/** Nom de l'éditeur : obligatoire, une ligne, sans adresse e-mail ni lien. */
export function editeurValide(brut: unknown): { ok: true; editeur: string } | { ok: false; message: string } {
  const e = typeof brut === "string" ? brut.replace(/\s+/g, " ").trim() : "";
  if (e.length < 2) return { ok: false, message: "Indiquez qui publie la page (votre nom, un pseudonyme ou une organisation)." };
  if (e.length > EDITEUR_MAX) return { ok: false, message: `Nom de l'éditeur trop long : ${EDITEUR_MAX} caractères au plus.` };
  if (/[<>]|https?:\/\/|@/.test(e)) return { ok: false, message: "Le nom de l'éditeur ne doit contenir ni lien ni adresse e-mail." };
  return { ok: true, editeur: e };
}

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ecirc: "ê", hellip: "…", mdash: "—", ndash: "–" };
function decoderEntites(t: string): string {
  return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, c: string) => {
    if (c[0] === "#") {
      const n = c[1] === "x" || c[1] === "X" ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITES[c.toLowerCase()] ?? m;
  });
}

/**
 * Texte d'un document SANS l'exécuter : balises retirées, scripts et styles
 * jetés, blocs séparés par des sauts de ligne. Sert de REPLI quand le rendu
 * réel (Chromium) n'est pas disponible — une page qui dessine tout en
 * JavaScript n'y laisse presque rien, d'où la capture du texte rendu.
 */
export function texteStatique(contenu: string, format: "html" | "markdown" | "react" | string): string {
  if (format === "markdown") return normaliserTexte(contenu.replace(/[#>*_`~]+/g, " "));
  if (format !== "html") return "";
  const sansCode = contenu
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?(p|div|section|article|header|footer|main|aside|nav|h[1-6]|li|ul|ol|tr|table|br|hr|blockquote|figure|figcaption|dt|dd|details|summary)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return normaliserTexte(decoderEntites(sansCode));
}

/** Espaces réduits, lignes vides fusionnées, coupé à `TEXTE_PUBLIC_MAX`. */
export function normaliserTexte(t: string): string {
  return t
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter((l, i, tout) => l || (i > 0 && tout[i - 1]))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, TEXTE_PUBLIC_MAX);
}

/** Description pour les moteurs et les aperçus : le début du texte, coupé au mot. */
export function descriptionPublique(texte: string, max = 160): string {
  const t = texte.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const coupe = t.slice(0, max - 1);
  const dernier = coupe.lastIndexOf(" ");
  return `${(dernier > max * 0.6 ? coupe.slice(0, dernier) : coupe).replace(/[\s,;:.–—-]+$/, "")}…`;
}

/** Ce que l'API de l'auteur renvoie. */
export interface PublicationPage {
  adresse: string;
  editeur: string;
  actif: boolean;
  publieeLe: string | null;
  depublieeLe: string | null;
  /** Version de la page dont le texte indexable est tiré ; null s'il n'y en a pas encore. */
  versionTexte: number | null;
  /** Le texte vient-il du rendu réel (Chromium) ou de la lecture statique ? */
  texteRendu: boolean;
}

/** Largeur et hauteur d'un PNG (en-tête IHDR), ou null : mise en page de l'image d'aperçu. */
export function taillePng(png: Buffer): { largeur: number; hauteur: number } | null {
  if (png.length < 24 || png.readUInt32BE(12) !== 0x49484452) return null;
  return { largeur: png.readUInt32BE(16), hauteur: png.readUInt32BE(20) };
}

/** Taille maximale d'une icône déclarée par la page (adresse `data:` complète). */
export const ICONE_MAX = 16_000;

/**
 * Icône d'onglet que la PAGE déclare (`<link rel="icon" href="data:…">`),
 * pour `/p/<adresse>` : le document vit dans un cadre, il ne peut pas changer
 * l'icône de l'onglet lui-même. Seulement une adresse `data:` (SVG, PNG,
 * ICO) — jamais une adresse externe, que chaque visiteur irait chercher —,
 * 16 000 caractères au plus, et un SVG sans script ni objet étranger. Sinon
 * null : l'icône de Getgents reste.
 */
export function iconeDeLaPage(contenu: string): string | null {
  const liens = contenu.slice(0, 200_000).match(/<link\b[^>]*>/gi) ?? [];
  for (const l of liens) {
    const rel = /\brel\s*=\s*["']([^"']*)["']/i.exec(l)?.[1]?.toLowerCase() ?? "";
    if (!rel.split(/\s+/).includes("icon")) continue;
    const href = /\bhref\s*=\s*"([^"]*)"/i.exec(l)?.[1] ?? /\bhref\s*=\s*'([^']*)'/i.exec(l)?.[1] ?? "";
    if (href.length > ICONE_MAX) continue;
    const m = /^data:image\/(svg\+xml|png|x-icon|vnd\.microsoft\.icon)(;charset=[\w-]+)?(;base64)?,/i.exec(href);
    if (!m) continue;
    if (m[1].toLowerCase() === "svg+xml") {
      let svg = href.slice(m[0].length);
      try {
        svg = m[3] ? Buffer.from(svg, "base64").toString("utf8") : decodeURIComponent(svg);
      } catch {
        continue;
      }
      if (/<script|foreignobject|\bon\w+\s*=|javascript:|<iframe|<image\b[^>]*href\s*=\s*["']?(?!data:)/i.test(svg)) continue;
    }
    return href;
  }
  return null;
}
