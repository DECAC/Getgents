/**
 * SIGNALEMENTS des lecteurs d'une page (15/12, demande de l'éditeur pour la
 * page « l'IA chez les candidats à la présidentielle ») — règles PURES.
 *
 * Le bouton d'engagement ne convient pas à une page diffusée largement : UNE
 * réponse par lien, un seul champ libre, et le bouton vit hors du document.
 * Ici, la page DESSINE son propre formulaire (à son style) et appelle
 * `window.getgents.signaler({titre, description, source})` ; l'amorce relaie
 * au parent, qui poste à Getgents. Plusieurs signalements par lien, sans nom
 * ni adresse : seul le texte saisi part.
 *
 * Anti-abus, tout côté serveur : longueurs, adresse de source en http(s),
 * doublon exact refusé, débit par lecteur (empreinte d'IP SALÉE, jamais l'IP,
 * effacée après 48 h) et plafond par page et par jour. L'auteur reçoit un
 * e-mail par signalement jusqu'à `COURRIELS_PAR_JOUR`, puis un seul
 * avertissement : un robot ne doit pas noyer sa boîte.
 */

import { createHash } from "crypto";

export const TITRE_SIGNALEMENT_MAX = 150;
export const DESCRIPTION_SIGNALEMENT_MAX = 2_000;
export const SOURCE_MAX = 500;
/** Envois admis par lecteur (empreinte d'IP) et par page, sur une heure glissante. */
export const PAR_LECTEUR_HEURE = 5;
/** Signalements admis par page sur 24 h glissantes. */
export const PAR_PAGE_JOUR = 100;
/** Au-delà, plus d'e-mail pour la journée (un seul avertissement au suivant). */
export const COURRIELS_PAR_JOUR = 20;
/** Effacement des signalements (annoncé aux lecteurs). */
export const CONSERVATION_JOURS = 365;
/** Effacement de l'empreinte d'IP, qui ne sert qu'au débit. */
export const EMPREINTE_IP_HEURES = 48;

export const STATUTS_SIGNALEMENT = ["nouveau", "retenu", "ecarte"] as const;
export type StatutSignalement = (typeof STATUTS_SIGNALEMENT)[number];

export const estStatut = (v: unknown): v is StatutSignalement => STATUTS_SIGNALEMENT.includes(v as StatutSignalement);

export interface SaisieSignalement {
  titre: string;
  description: string;
  /** Adresse http(s) normalisée, ou null. */
  source: string | null;
}

export interface Signalement extends SaisieSignalement {
  id: string;
  pageId: string;
  statut: StatutSignalement;
  createdAt: string;
  /** L'auteur a vu le signalement dans la fiche (pastille). */
  vueAt: string | null;
}

export type RefusSaisie = "titre_vide" | "titre_long" | "description_vide" | "description_longue" | "source_invalide" | "source_longue";

export const MESSAGE_SAISIE: Record<RefusSaisie, string> = {
  titre_vide: "Donnez un titre à votre signalement.",
  titre_long: `Le titre est trop long (${TITRE_SIGNALEMENT_MAX} caractères au plus).`,
  description_vide: "Décrivez ce que vous signalez.",
  description_longue: `La description est trop longue (${DESCRIPTION_SIGNALEMENT_MAX} caractères au plus).`,
  source_invalide: "La source doit être une adresse web complète (https://…).",
  source_longue: `L'adresse de la source est trop longue (${SOURCE_MAX} caractères au plus).`,
};

/** Texte d'une ligne : espaces resserrés, caractères de contrôle retirés. */
const uneLigne = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim() : "";

/** Texte multiligne : contrôles retirés (sauf retours), trois sauts au plus d'affilée. */
const plusieursLignes = (v: unknown) =>
  typeof v === "string"
    ? v
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : "";

/** Une adresse de source admissible : http(s), sans identifiants, normalisée. Null si absente. */
export function sourceValide(v: unknown): { ok: true; source: string | null } | { ok: false; refus: RefusSaisie } {
  const brut = uneLigne(v);
  if (!brut) return { ok: true, source: null };
  if (brut.length > SOURCE_MAX) return { ok: false, refus: "source_longue" };
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(brut) ? brut : `https://${brut}`);
  } catch {
    return { ok: false, refus: "source_invalide" };
  }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || !u.hostname.includes(".")) {
    return { ok: false, refus: "source_invalide" };
  }
  const s = u.toString();
  return s.length > SOURCE_MAX ? { ok: false, refus: "source_longue" } : { ok: true, source: s };
}

/** Valide ce qu'envoie la page. Le serveur ne fait confiance à rien de ce qui vient du document. */
export function saisieValide(brut: unknown): { ok: true; saisie: SaisieSignalement } | { ok: false; refus: RefusSaisie } {
  const o = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const titre = uneLigne(o.titre);
  if (!titre) return { ok: false, refus: "titre_vide" };
  if (titre.length > TITRE_SIGNALEMENT_MAX) return { ok: false, refus: "titre_long" };
  const description = plusieursLignes(o.description);
  if (!description) return { ok: false, refus: "description_vide" };
  if (description.length > DESCRIPTION_SIGNALEMENT_MAX) return { ok: false, refus: "description_longue" };
  const s = sourceValide(o.source);
  if (!s.ok) return s;
  return { ok: true, saisie: { titre, description, source: s.source } };
}

/**
 * Empreinte d'un signalement pour refuser un DOUBLON exact sur la même page
 * (même texte à la casse, aux accents et aux espaces près).
 */
export function empreinteSaisie(s: SaisieSignalement): string {
  const norme = (t: string) =>
    t
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  return createHash("sha256")
    .update(`${norme(s.titre)}\n${norme(s.description)}\n${s.source ?? ""}`)
    .digest("hex");
}

/**
 * Empreinte SALÉE de l'IP du lecteur, propre à la page : elle ne sert qu'à
 * compter ses envois ; sans le sel (secret du serveur), on ne remonte pas à
 * l'adresse. Null sans IP connue.
 */
export function empreinteIp(sel: string, pageId: string, ip: string | null): string | null {
  const i = (ip ?? "").trim();
  if (!i) return null;
  return createHash("sha256").update(`signalement:${sel}:${pageId}:${i}`).digest("hex").slice(0, 32);
}

/** Première adresse d'`x-forwarded-for` (celle du client, posée par Vercel). */
export const ipDe = (entete: string | null): string | null => (entete ?? "").split(",")[0].trim() || null;

export type DecisionCourriel = "envoyer" | "avertir" | "taire";

/** `deja` = signalements de la page sur 24 h AVANT celui-ci. */
export function decisionCourriel(deja: number): DecisionCourriel {
  if (deja < COURRIELS_PAR_JOUR) return "envoyer";
  return deja === COURRIELS_PAR_JOUR ? "avertir" : "taire";
}

/** Libellé d'un statut, pour la fiche et le connecteur. */
export const LIBELLE_STATUT: Record<StatutSignalement, string> = { nouveau: "Nouveau", retenu: "Retenu", ecarte: "Écarté" };

/** Ce que voit le lecteur, posé par Getgents (hors du document) après un envoi réussi. Fixe. */
export const MENTION_ENVOI = {
  fr: "Signalement transmis à l'auteur de la page. Seul le texte saisi est envoyé, sans votre nom ni votre adresse.",
  en: "Report sent to the page's author. Only the text you typed is sent, without your name or address.",
} as const;

/** Texte d'un signalement pour le connecteur (une entrée de liste). */
export function texteSignalement(s: Signalement): string {
  return [
    `• [${s.id}] ${s.createdAt.slice(0, 10)} · ${LIBELLE_STATUT[s.statut]} — ${s.titre}`,
    `  Source : ${s.source ?? "aucune"}`,
    ...s.description.split("\n").map((l) => `  ${l}`),
  ].join("\n");
}
