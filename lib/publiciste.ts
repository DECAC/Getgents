/**
 * Gent « Le Publiciste » — CONFORME À LA MAQUETTE (décision de l'éditeur,
 * 27/11) : `mockups/recit/publiciste/index.html`. Huit étapes, de l'entretien
 * à la validation de la direction ; chacune produit de VRAIES générations pour
 * le projet de l'auteur. Lot 1 : l'interface des huit étapes, l'entretien
 * réel et sa fiche « Ce que j'en retiens », l'enregistrement du projet.
 *
 * Pendant l'entretien, le gent tient la fiche à jour : à la fin de CHAQUE
 * réponse, il la recopie entière entre `<!--FICHE-->` et `<!--/FICHE-->`, en
 * JSON. Le bloc quitte le texte (jamais affiché brut) ; l'écran l'affiche à
 * côté de la conversation, comme dans la maquette.
 *
 * Module PUR : aucune dépendance au navigateur ni au serveur.
 */
import { ETAPES_DIRECTION, validerProposition, validerVoix, type EtapeDirection, type EtatVoix, type Proposition } from "@/lib/publicisteDirection";
import { validerStoryboard, type Storyboard } from "@/lib/publicisteStoryboard";
import { validerProduction, type EtatProduction } from "@/lib/publicisteProduction";

export const MARQUEUR_FICHE = "<!--FICHE-->";

/**
 * Le LIVRABLE du projet, choisi en cartes AVANT le brief (étape 0, maquette
 * `livrables.html`, décision du 30/11) : un seul par projet, modifiable. Seuls
 * les livrables CONSTRUITS sont proposés (motion design et présentation au
 * clic attendent leur lot). « Je ne sais pas encore » = `indecis` : le
 * Publiciste en propose un à la fin du brief, et le Résumé le fait choisir.
 */
export const LIVRABLES = [
  {
    id: "film-images",
    nom: "Film en images animées",
    desc: "Une image par scène, animée au montage : zoom lent, fondus. Avec voix, musique et sous-titres.",
    meta: ["Vidéo verticale", "≈ 2 $ par film", "≈ 10 min de fabrication"],
  },
  {
    id: "film-video",
    nom: "Film vidéo",
    desc: "De vraies séquences filmées à partir des mêmes images : les personnages bougent, la caméra aussi.",
    meta: ["Vidéo verticale", "≈ 5 à 8 $ par film", "≈ 15 à 25 min de fabrication"],
  },
] as const;
export type Livrable = (typeof LIVRABLES)[number]["id"] | "indecis";
export const nomLivrable = (l: Livrable | undefined) => LIVRABLES.find((x) => x.id === l)?.nom ?? null;

/** La première question, posée par l'écran (maquette `livrables.html`, état « Le brief commence »). */
export function premiereQuestion(l: Livrable | undefined): string {
  const n = nomLivrable(l);
  return n
    ? `Bonjour. Vous voulez un ${n.charAt(0).toLowerCase()}${n.slice(1)} : avant de parler d'images, racontez-moi votre marque. Qu'est-ce que vous vendez, au fond ?`
    : "Bonjour. Avant de parler de forme, racontez-moi votre marque. Qu'est-ce que vous vendez, au fond ? Je vous proposerai ensuite le livrable qui la sert le mieux.";
}

/** Ce que le gent apprend du livrable, joint à chaque message du brief (jamais affiché). */
export function contexteLivrable(l: Livrable | undefined): string {
  const n = nomLivrable(l);
  return n
    ? `Livrable choisi par l'auteur avant le brief : ${n}. Ne redemande pas la forme ; demande seulement où ce sera vu et la durée.`
    : `Livrable : pas encore choisi. À la fin du brief, propose en une phrase celui qui sert le mieux l'histoire, parmi : ${LIVRABLES.map((x) => `« ${x.nom} » (${x.desc})`).join(" ; ")}.`;
}
export const MARQUEUR_FICHE_FIN = "<!--/FICHE-->";

/** Les étapes de la maquette, dans son ordre et avec ses mots. */
export const ETAPES_PUBLICISTE = [
  { id: "entretien", nom: "Le brief" },
  { id: "visuel", nom: "Direction visuelle" },
  { id: "typo", nom: "Typographie" },
  { id: "couleurs", nom: "Couleurs" },
  { id: "musique", nom: "Musique" },
  { id: "voix", nom: "Voix" },
  { id: "storyboard", nom: "Storyboard" },
  { id: "recap", nom: "Résumé" },
  // Après validation seulement (30/11, maquette production.html) : suivre et retoucher la fabrication du film.
  { id: "production", nom: "Production" },
] as const;
export type EtapePubliciste = (typeof ETAPES_PUBLICISTE)[number]["id"];

/** Les rubriques de la fiche, celles de la maquette (FICHE_FOND, FICHE_FORME). */
export const RUBRIQUES_FOND = [
  { cle: "vend", libelle: "Ce qu'il vend" },
  { cle: "pourQui", libelle: "Pour qui" },
  { cle: "coeur", libelle: "Le cœur" },
  { cle: "ressenti", libelle: "Ce que doit ressentir celui qui regarde" },
  { cle: "aEviter", libelle: "À ne pas dire" },
  { cle: "matiere", libelle: "Ce qu'on a sous la main" },
] as const;
export const RUBRIQUES_FORME = [
  { cle: "ou", libelle: "Où ce sera vu" },
  { cle: "forme", libelle: "Forme pressentie" },
  { cle: "aMontrer", libelle: "À montrer aussi" },
] as const;

type CleFond = (typeof RUBRIQUES_FOND)[number]["cle"];
type CleForme = (typeof RUBRIQUES_FORME)[number]["cle"];

export interface FichePubliciste {
  /** Nom du projet, court (« Le premier couteau »). */
  projet: string;
  /** La marque ou l'auteur pour qui on travaille. */
  marque: string;
  fond: Partial<Record<CleFond, string>>;
  forme: Partial<Record<CleForme, string>>;
  /** La forme est-elle tranchée, ou seulement pressentie ? */
  formeDecidee: boolean;
  /** Le gent juge l'entretien suffisant pour passer à la direction artistique. */
  pret: boolean;
}

export const FICHE_VIDE: FichePubliciste = { projet: "", marque: "", fond: {}, forme: {}, formeDecidee: false, pret: false };

const texte = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Valide et nettoie une fiche venue du modèle ou du navigateur. */
export function validerFiche(brut: unknown): FichePubliciste | null {
  if (!brut || typeof brut !== "object") return null;
  const o = brut as Record<string, unknown>;
  const lire = <K extends string>(src: unknown, rubriques: readonly { cle: K }[]): Partial<Record<K, string>> => {
    const r: Partial<Record<K, string>> = {};
    if (!src || typeof src !== "object") return r;
    for (const { cle } of rubriques) {
      const v = texte((src as Record<string, unknown>)[cle], 400);
      if (v) r[cle] = v;
    }
    return r;
  };
  return {
    projet: texte(o.projet, 80),
    marque: texte(o.marque, 80),
    fond: lire(o.fond, RUBRIQUES_FOND),
    forme: lire(o.forme, RUBRIQUES_FORME),
    formeDecidee: o.formeDecidee === true,
    pret: o.pret === true,
  };
}

/**
 * Retire de la réponse le bloc de la fiche (le DERNIER, s'il y en a
 * plusieurs) et le rend validé. Un bloc illisible ou coupé part quand même.
 */
export function extraireFiche(raw: string): { text: string; fiche?: FichePubliciste } {
  const motif = /<!--FICHE-->([\s\S]*?)<!--\/FICHE-->/g;
  let dernier: string | null = null;
  for (const m of raw.matchAll(motif)) dernier = m[1];
  let text = raw.replace(motif, "");
  const ouvert = text.indexOf(MARQUEUR_FICHE);
  if (ouvert >= 0) text = text.slice(0, ouvert);
  text = text.replace(/\n{3,}/g, "\n\n").trim();
  if (dernier === null) return { text };
  const json = dernier.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const fiche = validerFiche(JSON.parse(json));
    return fiche ? { text, fiche } : { text };
  } catch {
    return { text };
  }
}

/** Nombre de rubriques remplies, sur le total : l'avancement de l'entretien. */
export function remplissage(f: FichePubliciste): { remplies: number; total: number } {
  const total = RUBRIQUES_FOND.length + RUBRIQUES_FORME.length;
  const remplies = Object.values(f.fond).filter(Boolean).length + Object.values(f.forme).filter(Boolean).length;
  return { remplies, total };
}

/** Consigne de l'entretien, jointe au prompt du gent. Elle fixe la conduite et la FORME de la fiche. */
export function consignePubliciste(): string {
  const fond = RUBRIQUES_FOND.map((r) => `"${r.cle}" (${r.libelle})`).join(", ");
  const forme = RUBRIQUES_FORME.map((r) => `"${r.cle}" (${r.libelle})`).join(", ");
  return (
    "RÔLE PUBLICISTE — LE BRIEF : tu mènes le brief (un entretien, une question à la fois) qui ouvre un projet de communication pour la marque de l'utilisateur. " +
    "L'écran a déjà posé la première question, avant le premier message de l'utilisateur : « Racontez-moi votre marque. Qu'est-ce que vous vendez, au fond ? » ; " +
    "sa première réponse y répond. Le livrable (film en images animées, film vidéo…) est donné dans un bloc [LIVRABLE]…[/LIVRABLE] joint aux messages de l'utilisateur ; suis-le, et ne mentionne jamais ce bloc. " +
    "Une seule question à la fois, courte et concrète. D'abord le FOND : ce qu'il vend et à qui, le souvenir ou l'émotion au cœur de sa marque " +
    "(cherche l'histoire vraie, un lieu, une odeur, un geste), ce que doit ressentir celui qui verra le résultat, ce qu'il ne faut surtout pas dire, " +
    "et ce qu'on a sous la main (photos, images, une voix). Puis la FORME : où ce sera vu, et la forme pressentie (film court, histoire qu'on fait " +
    "avancer au clic, présentation animée…) ; la forme peut rester pressentie, elle s'affine pendant la direction artistique. " +
    "Reformule ce que tu as compris quand c'est utile, et dis franchement quand une idée sonne comme une publicité banale. " +
    "Huit à dix questions suffisent ; appelle cet échange « le brief » si tu le nommes ; quand tu as de quoi travailler, dis-le et annonce la suite : la direction artistique, trois pistes à chaque étape, et ta recommandation. " +
    `À la fin de CHAQUE réponse, recopie la fiche ENTIÈRE, à jour, entre ${MARQUEUR_FICHE} et ${MARQUEUR_FICHE_FIN}, chacun seul sur sa ligne, en JSON strict : ` +
    '{"projet": "nom court du projet", "marque": "…", "fond": {…}, "forme": {…}, "formeDecidee": false, "pret": false}. ' +
    `Clés de "fond" : ${fond}. Clés de "forme" : ${forme}. ` +
    "Chaque valeur est une phrase courte, dans les mots de l'utilisateur ; une rubrique encore inconnue est absente, jamais inventée. " +
    '"pret" passe à true seulement quand le fond est assez clair pour proposer une direction artistique. ' +
    "Ce bloc n'est pas affiché : l'utilisateur voit la fiche à côté de la conversation. Ne le mentionne jamais."
  );
}

export const PROMPT_PUBLICISTE_DEFAUT =
  "Tu es mon publiciste. Tu m'aides à raconter ma marque avec justesse : tu cherches l'histoire vraie derrière ce que je vends, " +
  "plutôt que la liste de mes produits, et tu me dis franchement quand une idée sonne comme une publicité banale.";

/** Ce qui est gardé du projet (table `publiciste_projets`, migration 040). Grandit à chaque lot. */
export interface EtatProjet {
  etape: EtapePubliciste;
  fiche: FichePubliciste;
  /** Choix de l'auteur, étape par étape (identifiants des pistes). */
  choix: Partial<Record<Exclude<EtapePubliciste, "entretien" | "recap" | "production">, string>>;
  /** Lot 2 : la proposition en cours de chaque étape de direction (trois pistes). */
  direction?: Partial<Record<EtapeDirection, Proposition>>;
  /** Coût cumulé des appels de TEXTE (pistes) ; les fichiers ont le leur. */
  depenseTexte?: number;
  /** Lot 3 : le casting des voix (texte d'essai, extraits, voix écartées, jeu). */
  voix?: EtatVoix;
  /** Coût cumulé des voix générées, quand le fournisseur le donne. */
  depenseVoix?: number;
  /** Lot 4 : le storyboard (scènes, croquis, révision proposée). */
  storyboard?: Storyboard;
  /** Étape 0 : le livrable choisi avant le brief (absent sur un projet d'avant le 30/11 : film en images animées). */
  livrable?: Livrable;
  /** Film vidéo : la qualité de chaque plan, choisie au Résumé (absente = la suggestion du Publiciste). */
  qualites?: Record<string, "std" | "soigne">;
  /** Lot 4 : la direction est validée par l'auteur — c'est ce clic qui lance la production. */
  valide?: boolean;
  /** Production : images finales, musique complète (le film, lui, reste dans le navigateur). */
  production?: EtatProduction;
}

export const ETAT_VIDE: EtatProjet = { etape: "entretien", fiche: FICHE_VIDE, choix: {} };
export const ETAT_MAX_OCTETS = 200_000;

/** Valide un état envoyé par le navigateur avant de l'écrire. Rend null s'il est refusé. */
export function validerEtat(brut: unknown): EtatProjet | null {
  if (!brut || typeof brut !== "object") return null;
  try {
    if (JSON.stringify(brut).length > ETAT_MAX_OCTETS) return null;
  } catch {
    return null;
  }
  const o = brut as Record<string, unknown>;
  let etape = ETAPES_PUBLICISTE.some((e) => e.id === o.etape) ? (o.etape as EtapePubliciste) : "entretien";
  if (etape === "production" && o.valide !== true) etape = "recap";
  const choix: EtatProjet["choix"] = {};
  if (o.choix && typeof o.choix === "object") {
    for (const e of ETAPES_PUBLICISTE) {
      if (e.id === "entretien" || e.id === "recap" || e.id === "production") continue;
      const v = texte((o.choix as Record<string, unknown>)[e.id], 60);
      if (v) choix[e.id] = v;
    }
  }
  const direction: EtatProjet["direction"] = {};
  if (o.direction && typeof o.direction === "object") {
    for (const e of ETAPES_DIRECTION) {
      const p = (o.direction as Record<string, unknown>)[e] as Record<string, unknown> | undefined;
      if (!p) continue;
      const v = validerProposition(e, { ...p, pistes: p[e] ?? p.pistes }, typeof p.remarque === "string" ? p.remarque : undefined);
      if (v) direction[e] = { ...v, recommandee: typeof p.recommandee === "string" ? p.recommandee : v.recommandee };
    }
  }
  const depense = typeof o.depenseTexte === "number" && Number.isFinite(o.depenseTexte) && o.depenseTexte >= 0 ? Math.min(o.depenseTexte, 1000) : 0;
  const voix = validerVoix(o.voix);
  const depVoix = typeof o.depenseVoix === "number" && Number.isFinite(o.depenseVoix) && o.depenseVoix >= 0 ? Math.min(o.depenseVoix, 1000) : 0;
  const storyboard = validerStoryboard(o.storyboard);
  const production = validerProduction(o.production);
  const livrable = o.livrable === "indecis" || LIVRABLES.some((l) => l.id === o.livrable) ? (o.livrable as Livrable) : undefined;
  const qualites: Record<string, "std" | "soigne"> = {};
  if (o.qualites && typeof o.qualites === "object") {
    for (const [id, q] of Object.entries(o.qualites as Record<string, unknown>).slice(0, 30)) if (/^s[a-z0-9]{1,12}$/.test(id) && (q === "std" || q === "soigne")) qualites[id] = q;
  }
  return {
    etape,
    fiche: validerFiche(o.fiche) ?? FICHE_VIDE,
    choix,
    direction,
    depenseTexte: depense,
    ...(voix ? { voix } : {}),
    depenseVoix: depVoix,
    ...(storyboard ? { storyboard } : {}),
    ...(o.valide === true ? { valide: true } : {}),
    ...(production ? { production } : {}),
    ...(livrable ? { livrable } : {}),
    ...(Object.keys(qualites).length ? { qualites } : {}),
  };
}

// ── Plusieurs projets par gent (migration 041 ; maquette « Vos projets ») ──

export const NOM_MAX = 80;
export const PROJETS_MAX_PAR_GENT = 100;

export type StatutProjet = "entretien" | "direction" | "validee";

/** Le nom affiché : celui donné par l'auteur, sinon celui de la fiche, sinon « Nouveau projet ». */
export function nomAffiche(nom: string, fiche: FichePubliciste): string {
  return nom.trim() || fiche.projet || "Nouveau projet";
}

export function validerNom(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  const n = brut.replace(/\s+/g, " ").trim().slice(0, NOM_MAX);
  return n;
}

/** Ce que montre une carte de « Vos projets » : statut, étape en cours, avancement. */
export function resumeProjet(etat: EtatProjet): { statut: StatutProjet; index: number; libelle: string } {
  const index = Math.max(0, ETAPES_PUBLICISTE.findIndex((e) => e.id === etat.etape));
  if (etat.valide) {
    const p = etat.production;
    const n = etat.storyboard?.scenes.length ?? 0;
    const faites = p ? Object.values(p.images).filter((i) => i.fichier).length : 0;
    const plans = p && etat.livrable === "film-video" ? Object.values(p.videos ?? {}).filter((v) => v.fichier).length + (p.figes?.length ?? 0) : n;
    const libelle = !p
      ? "Validée · production à lancer"
      : faites < n || !p.musique
        ? `Production · ${faites} image${faites > 1 ? "s" : ""} sur ${n}`
        : plans < n
          ? `Production · ${plans} plan${plans > 1 ? "s" : ""} filmé${plans > 1 ? "s" : ""} sur ${n}`
          : "Production · film prêt à monter";
    return { statut: "validee", index: 8, libelle };
  }
  if (etat.etape === "entretien" && !etat.fiche.pret) {
    const { remplies, total } = remplissage(etat.fiche);
    return { statut: "entretien", index: 0, libelle: remplies ? `Le brief · fiche remplie à ${remplies} sur ${total}` : "Le brief · à commencer" };
  }
  return { statut: "direction", index, libelle: index ? `Étape ${index} sur 8 · ${ETAPES_PUBLICISTE[index].nom}` : "Le brief · terminé" };
}

/** Le fil de conversation de l'entretien d'un projet, dans l'espace du gent. */
export const filDuProjet = (projetId: string) => `projet-${projetId}`;
