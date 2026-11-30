/**
 * Publiciste, PRODUCTION (30/11 ; maquette `mockups/recit/publiciste/production.html`) :
 * après « Valider », le film se fabrique — une image finale par scène, la
 * musique complète, les répliques de la voix choisie, puis le montage MP4
 * 9:16 dans le navigateur. « Valider » est le seul point de décision ;
 * « Production » suit et retouche (refaire une image, la musique).
 *
 * Mesures du 30/11 : images `gemini-3-pro-image` en 2K (1536×2752, 0,137 $,
 * ~23 s ; même prix que le 1K) ; musique `lyria-3-pro-preview` (0,08 $,
 * ~17 s, durée NON maîtrisée : ~50 s demandées, 71,7 s rendues — coupée au
 * montage). Piège payé : un univers décrit « dessin, puis vraies images »
 * mélange les deux DANS chaque image — d'où un PLAN qui tranche, scène par
 * scène, « dessin » ou « photo », et une « bible » commune (personnages,
 * lieux) pour que les images se ressemblent d'une scène à l'autre.
 *
 * Module PUR.
 */
import type { FichePubliciste } from "@/lib/publiciste";
import { resumeFiche } from "@/lib/publicisteDirection";
import type { Scene } from "@/lib/publicisteStoryboard";

export const MODELE_IMAGE_FINALE = "google/gemini-3-pro-image";
export const FORMAT_IMAGE_FINALE = "9:16";
export const TAILLE_IMAGE_FINALE = "2K";
export const COUT_IMAGE_ESTIME = 0.14;
export const MODELE_MUSIQUE_COMPLETE = "google/lyria-3-pro-preview";
export const COUT_MUSIQUE_ESTIME = 0.08;

export type Nature = "dessin" | "photo";

// ── Film VIDÉO (maquette `production-video.html`, validée le 30/11) ──
// Famille Veo seulement (rendu homogène). Mesuré le 30/11 : Veo 3.1 Lite,
// 1080p, 9:16, sans son, 6 s → 0,30 $, ~110 s. Veo 3.1 (« soigné ») : prix
// lu sur OpenRouter (0,20 $/s sans son), JAMAIS essayé (décision de l'éditeur).
export const MODELES_VIDEO = { std: "google/veo-3.1-lite", soigne: "google/veo-3.1" } as const;
export const PRIX_SECONDE_VIDEO = { std: 0.05, soigne: 0.2 } as const;
export type QualitePlan = keyof typeof MODELES_VIDEO;
/** Durées qu'accepte Veo : le plan prend celle juste au-dessus de la scène, le montage n'en garde que le début. */
export const DUREES_VEO = [4, 6, 8] as const;
export const dureePlan = (dureeScene: number) => DUREES_VEO.find((d) => d >= dureeScene - 0.05) ?? 8;
export const prixPlan = (dureeScene: number, q: QualitePlan) => Math.round(dureePlan(dureeScene) * PRIX_SECONDE_VIDEO[q] * 100) / 100;

const MOTIFS_SOIGNE: [RegExp, string][] = [
  [/\b(mains?|doigts?|paumes?)\b/i, "Gros plan de mains : la qualité standard réussit mal les doigts en mouvement."],
  [/\b(visages?|regards?|sourires?|yeux)\b/i, "Un visage en gros plan : il doit rester le même du début à la fin du plan."],
];
/**
 * Les plans que le Publiciste propose de SOIGNER : deux au plus, les gros
 * plans de mains puis de visages (repérés dans « On voit », sans modèle).
 * Une suggestion, pas une mesure : la qualité soignée n'a pas été essayée.
 */
export function suggererSoignes(scenes: Pick<Scene, "id" | "voit">[]): Record<string, string> {
  const res: Record<string, string> = {};
  for (const [motif, raison] of MOTIFS_SOIGNE) {
    for (const s of scenes) {
      if (Object.keys(res).length >= 2) return res;
      if (!res[s.id] && motif.test(s.voit)) res[s.id] = raison;
    }
  }
  return res;
}
/** La qualité de chaque plan : le choix de l'auteur, sinon la suggestion. */
export function qualitesPlans(scenes: Pick<Scene, "id" | "voit">[], choix: Record<string, QualitePlan> | undefined): Record<string, QualitePlan> {
  const sugg = suggererSoignes(scenes);
  return Object.fromEntries(scenes.map((s) => [s.id, choix?.[s.id] ?? (sugg[s.id] ? "soigne" : "std")]));
}

/** Un plan filmé : le travail en cours chez le fournisseur, puis le fichier rangé. */
export interface PlanVideo {
  /** Identifiant du travail chez OpenRouter, tant qu'il n'est pas rangé. */
  job?: string;
  qualite: QualitePlan;
  /** Durée demandée (4, 6 ou 8 s). */
  duree: number;
  /** L'image de départ filmée : si l'image change, le plan est à refaire. */
  image: string;
  fichier?: string;
  cout?: number;
  remarque?: string;
}

export interface ImageFinale {
  /** Fichier rangé (JPEG), son coût, et le « On voit » qu'elle illustre. */
  fichier?: string;
  cout?: number;
  voit?: string;
  /** La dernière remarque de l'auteur (« Refaire cette image »). */
  remarque?: string;
}

export interface PlanImages {
  /** Ce qui vaut pour toutes les images : technique, lumière, personnages et lieux récurrents. */
  bible: string;
  scenes: Record<string, { nature: Nature; prompt: string; mouvement?: string }>;
}

export interface EtatProduction {
  /** Date du clic « Valider et lancer la production ». */
  lancee: string;
  plan?: PlanImages;
  images: Record<string, ImageFinale>;
  musique?: { fichier: string; cout: number };
  /** Film vidéo : un plan par scène. */
  videos?: Record<string, PlanVideo>;
  /** Film vidéo : scènes où l'auteur garde l'image animée au lieu du plan filmé. */
  figes?: string[];
  /** Tout ce qu'a coûté la production, images refaites comprises (le texte du plan aussi). */
  depense: number;
}

const txt = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const fichier = (v: unknown, prefixe: string) => (typeof v === "string" && new RegExp(`^${prefixe}-[a-z0-9-]{1,80}$`).test(v) ? v : undefined);
const montant = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(v, 1000) : undefined);
const ID = /^s[a-z0-9]{1,12}$/;
/** Identifiant d'un travail vidéo d'OpenRouter (« gen-vid-… »). */
export const JOB_VIDEO = /^[A-Za-z0-9_-]{6,80}$/;

/** Le plan rendu par le modèle, ou celui enregistré. Les scènes inconnues sont écartées. */
export function validerPlan(brut: unknown, ids?: string[]): PlanImages | null {
  if (!brut || typeof brut !== "object") return null;
  const o = brut as Record<string, unknown>;
  const bible = txt(o.bible, 1500);
  const scenes: PlanImages["scenes"] = {};
  const liste = Array.isArray(o.scenes)
    ? o.scenes
    : o.scenes && typeof o.scenes === "object"
      ? Object.entries(o.scenes as Record<string, unknown>).map(([id, v]) => ({ ...(v as object), id }))
      : [];
  for (const s of liste.slice(0, 20)) {
    const r = (s ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null;
    const prompt = txt(r.prompt, 1500);
    if (!id || !prompt || (ids && !ids.includes(id))) continue;
    const mouvement = txt(r.mouvement, 600);
    scenes[id] = { nature: r.nature === "dessin" ? "dessin" : "photo", prompt, ...(mouvement ? { mouvement } : {}) };
  }
  if (!bible || !Object.keys(scenes).length) return null;
  if (ids && ids.some((i) => !scenes[i])) return null;
  return { bible, scenes };
}

export function validerProduction(brut: unknown): EtatProduction | undefined {
  if (!brut || typeof brut !== "object") return undefined;
  const o = brut as Record<string, unknown>;
  const lancee = typeof o.lancee === "string" && !Number.isNaN(Date.parse(o.lancee)) ? o.lancee : null;
  if (!lancee) return undefined;
  const images: EtatProduction["images"] = {};
  if (o.images && typeof o.images === "object") {
    for (const [id, v] of Object.entries(o.images as Record<string, unknown>).slice(0, 20)) {
      if (!ID.test(id)) continue;
      const r = (v ?? {}) as Record<string, unknown>;
      const f = fichier(r.fichier, "image");
      const c = montant(r.cout);
      images[id] = {
        ...(f ? { fichier: f, voit: txt(r.voit, 600) } : {}),
        ...(f && c !== undefined ? { cout: c } : {}),
        ...(txt(r.remarque, 400) ? { remarque: txt(r.remarque, 400) } : {}),
      };
    }
  }
  const m = o.musique as Record<string, unknown> | undefined;
  const mf = m ? fichier(m.fichier, "musique") : undefined;
  const plan = validerPlan(o.plan) ?? undefined;
  const videos: Record<string, PlanVideo> = {};
  if (o.videos && typeof o.videos === "object") {
    for (const [id, v] of Object.entries(o.videos as Record<string, unknown>).slice(0, 20)) {
      if (!ID.test(id)) continue;
      const r = (v ?? {}) as Record<string, unknown>;
      const image = fichier(r.image, "image");
      const qualite: QualitePlan = r.qualite === "soigne" ? "soigne" : "std";
      const duree = DUREES_VEO.find((d) => d === r.duree);
      if (!image || !duree) continue;
      const f = fichier(r.fichier, "video");
      const job = typeof r.job === "string" && JOB_VIDEO.test(r.job) ? r.job : undefined;
      const c = montant(r.cout);
      videos[id] = {
        qualite,
        duree,
        image,
        ...(f ? { fichier: f } : job ? { job } : {}),
        ...(f && c !== undefined ? { cout: c } : {}),
        ...(txt(r.remarque, 400) ? { remarque: txt(r.remarque, 400) } : {}),
      };
    }
  }
  const figes = Array.isArray(o.figes) ? [...new Set(o.figes.filter((x): x is string => typeof x === "string" && ID.test(x)))].slice(0, 20) : [];
  return {
    lancee,
    ...(plan ? { plan } : {}),
    images,
    ...(Object.keys(videos).length ? { videos } : {}),
    ...(figes.length ? { figes } : {}),
    ...(mf ? { musique: { fichier: mf, cout: montant(m!.cout) ?? 0 } } : {}),
    depense: montant(o.depense) ?? 0,
  };
}

export interface ContexteProduction {
  univers?: { nom: string; desc: string };
  palette?: { nom: string; couleurs: string[] };
}

/** Le plan des images : UN appel, qui tranche dessin / photo par scène et écrit une bible commune. */
export function consignePlanImages(fiche: FichePubliciste, c: ContexteProduction, scenes: Scene[], video = false): string {
  const liste = scenes.map((s) => ({ id: s.id, titre: s.titre, voit: s.voit }));
  return (
    "Tu es le Publiciste. La direction artistique est validée : tu prépares les IMAGES FINALES du film, une par scène, pour un modèle d'image. " +
    "Format vertical 9:16. Tu écris en français. Tu réponds UNIQUEMENT par un objet JSON valide, sans texte autour.\n\n" +
    `LE BRIEF :\n${resumeFiche(fiche) || "(fiche vide)"}\n` +
    (c.univers ? `\nUNIVERS VISUEL CHOISI : ${c.univers.nom} — ${c.univers.desc}` : "") +
    (c.palette ? `\nPALETTE CHOISIE : ${c.palette.nom} (${c.palette.couleurs.join(", ")})` : "") +
    `\n\nLES SCÈNES :\n${JSON.stringify(liste)}\n\n` +
    "RÈGLES :\n" +
    "- Pour CHAQUE scène, tranche : \"dessin\" ou \"photo\". Jamais les deux dans une même image : si l'univers fait passer du dessin à la photo, décide où se fait le passage.\n" +
    "- La « bible » fixe ce qui revient d'une image à l'autre : technique (dessin ou photo, grain, lumière), et l'apparence PRÉCISE des personnages et lieux récurrents (âge, vêtements, cheveux, matières), pour qu'on les reconnaisse d'une scène à l'autre.\n" +
    "- Chaque « prompt » décrit l'image seule, concrètement : cadrage, action, lumière, matières. Aucun texte lisible, aucun logo, aucune bulle, aucune marque réelle. Jamais de rendu lisse ou « image de synthèse ».\n" +
    (video
      ? "- Le film est VIDÉO : chaque image sera la PREMIÈRE image d'un plan filmé de 4 à 8 secondes. Pour chaque scène, « mouvement » décrit ce qui bouge pendant le plan, simplement : un geste, un mouvement de caméra lent. Personne n'entre ni ne sort du cadre, aucun objet n'apparaît ; le style de l'image ne change pas.\n\n" +
        'Format : {"bible": "…", "scenes": [{"id": "id de la scène", "nature": "dessin" | "photo", "prompt": "…", "mouvement": "…"}]}'
      : '\nFormat : {"bible": "…", "scenes": [{"id": "id de la scène", "nature": "dessin" | "photo", "prompt": "…"}]}')
  );
}

/** Ce qu'on demande au modèle d'image pour une scène : la bible, la nature, la scène, et la correction éventuelle. */
export function promptImageFinale(plan: PlanImages, sceneId: string, palette?: ContexteProduction["palette"], remarque?: string): string {
  const s = plan.scenes[sceneId];
  if (!s) return "";
  return (
    `Image finale d'un film vertical 9:16, plan de cinéma, ${s.nature === "dessin" ? "un DESSIN (pas de photo dans l'image)" : "une PHOTOGRAPHIE réelle (pas de dessin dans l'image)"}. ` +
    "Aucun texte lisible, aucun logo, aucune bulle. Jamais de rendu lisse ou « image de synthèse ». " +
    `Constantes du film : ${plan.bible} ` +
    (palette ? `Palette : ${palette.couleurs.join(", ")}. ` : "") +
    `Scène : ${s.prompt}` +
    (remarque ? ` Correction demandée par l'auteur : ${remarque}` : "")
  ).slice(0, 3800);
}

/**
 * Ce qu'on demande à Veo pour un plan. Leçon de l'essai du 30/11 : le Lite
 * DÉRIVE en fin de plan (personnage sorti, objet qui flotte) — d'où le
 * cadre tenu jusqu'au bout, écrit noir sur blanc.
 */
export function promptPlanVideo(plan: PlanImages, sceneId: string, voit: string, remarque?: string): string {
  const s = plan.scenes[sceneId];
  const mouvement = s?.mouvement || voit;
  return (
    `Plan vertical 9:16, lent et calme. ${mouvement} ` +
    `${s?.nature === "dessin" ? "C'est un dessin : il reste un dessin, son trait ne change pas." : "Image photographique réaliste."} ` +
    "Caméra presque fixe. Le cadre reste le même jusqu'à la fin du plan : personne n'entre ni ne sort, aucun objet n'apparaît ni ne flotte. Aucun texte, aucun logo, pas de coupe." +
    (remarque ? ` Correction demandée par l'auteur : ${remarque}` : "")
  ).slice(0, 1800);
}

export const nomFichierVideo = (sceneId: string, quand = Date.now()) => `video-${sceneId}-${quand.toString(36)}`.slice(0, 88);

/** Un plan est à (re)filmer : l'image est prête, la scène n'est pas gardée en image, et aucun plan ne filme CETTE image. */
export function planAFilmer(p: EtatProduction, sceneId: string): boolean {
  const img = p.images[sceneId]?.fichier;
  if (!img || p.figes?.includes(sceneId)) return false;
  const v = p.videos?.[sceneId];
  return !v || v.image !== img || (!v.fichier && !v.job);
}

/** Le plan utilisable au montage, s'il filme bien l'image actuelle de la scène. */
export function planPret(p: EtatProduction, sceneId: string): PlanVideo | null {
  const v = p.videos?.[sceneId];
  return v?.fichier && v.image === p.images[sceneId]?.fichier && !p.figes?.includes(sceneId) ? v : null;
}

/** L'estimation du film VIDÉO montrée au Résumé. */
export function devisVideo(scenes: Pick<Scene, "id" | "duree">[], qualites: Record<string, QualitePlan>, repliquesADire: number) {
  const sec = (q: QualitePlan) => scenes.filter((s) => qualites[s.id] === q).reduce((a, s) => a + dureePlan(s.duree), 0);
  const nb = (q: QualitePlan) => scenes.filter((s) => qualites[s.id] === q).length;
  const pl = (n: number) => (n > 1 ? "s" : "");
  const lignes: { libelle: string; cout: number | null; note?: string }[] = [
    { libelle: `${scenes.length} images de départ (Gemini 3 Pro Image, 2K)`, cout: Math.round(scenes.length * COUT_IMAGE_ESTIME * 100) / 100 },
    { libelle: `${nb("std")} plan${pl(nb("std"))} standard, ${sec("std")} s filmées (Veo 3.1 Lite)`, cout: Math.round(sec("std") * PRIX_SECONDE_VIDEO.std * 100) / 100 },
    ...(nb("soigne")
      ? [{ libelle: `${nb("soigne")} plan${pl(nb("soigne"))} soigné${pl(nb("soigne"))}, ${sec("soigne")} s filmées (Veo 3.1)`, cout: Math.round(sec("soigne") * PRIX_SECONDE_VIDEO.soigne * 100) / 100 }]
      : []),
    { libelle: "Musique complète (Lyria 3 Pro)", cout: COUT_MUSIQUE_ESTIME },
    repliquesADire
      ? { libelle: `Voix : ${repliquesADire} réplique${pl(repliquesADire)} à dire`, cout: null, note: "facturée par Google ou Mistral" }
      : { libelle: "Voix : les répliques, déjà dites pour l'animatique", cout: null, note: "déjà faites" },
    { libelle: "Montage et vidéo MP4, dans votre navigateur", cout: 0 },
  ];
  return lignes;
}

export function promptMusiqueComplete(demande: string, ressenti: string, duree: number): string {
  return `Morceau INSTRUMENTAL, sans aucune voix, sans paroles ni chant. Durée : au moins ${Math.ceil(duree + 5)} secondes, avec une fin franche. ${demande}. ${ressenti}`.slice(0, 1200);
}

export const nomFichierImage = (sceneId: string, quand = Date.now()) => `image-${sceneId}-${quand.toString(36)}`.slice(0, 88);
export const nomFichierMusiqueComplete = (quand = Date.now()) => `musique-complete-${quand.toString(36)}`;

/** L'estimation montrée à « Valider » (le seul point de décision). */
export function devisProduction(nbScenes: number, repliquesADire: number): { libelle: string; cout: number | null; note?: string }[] {
  return [
    { libelle: `${nbScenes} images finales (Gemini 3 Pro Image, 2K)`, cout: Math.round(nbScenes * COUT_IMAGE_ESTIME * 100) / 100 },
    { libelle: "Musique complète (Lyria 3 Pro)", cout: COUT_MUSIQUE_ESTIME },
    repliquesADire
      ? { libelle: `Voix : ${repliquesADire} réplique${repliquesADire > 1 ? "s" : ""} à dire`, cout: null, note: "facturée par Google ou Mistral" }
      : { libelle: "Voix : les répliques, déjà dites pour l'animatique", cout: null, note: "déjà faites" },
    { libelle: "Montage et vidéo MP4, dans votre navigateur", cout: 0 },
  ];
}

/** Ce qui reste à produire. */
export function restant(p: EtatProduction | undefined, scenes: Scene[]): { images: string[]; musique: boolean; plan: boolean } {
  return {
    plan: !p?.plan || scenes.some((s) => !p.plan!.scenes[s.id]),
    images: scenes.filter((s) => !p?.images[s.id]?.fichier).map((s) => s.id),
    musique: !p?.musique,
  };
}

/** Une image dont la scène a changé depuis (« On voit » réécrit au storyboard). */
export const imagePerimee = (img: ImageFinale | undefined, s: Scene) => !!img?.fichier && !!img.voit && img.voit !== s.voit;

/** L'instant de fabrication d'un fichier, lu dans son nom (`…-<base36>`). */
const instant = (nom: string) => parseInt(nom.slice(nom.lastIndexOf("-") + 1), 36) || 0;

/**
 * Reprise : parmi les fichiers déjà rangés, le plus récent de chaque scène
 * MANQUANTE (et la musique, si elle manque). Ces fichiers ont été payés par
 * un onglet fermé avant d'avoir pu les inscrire dans le projet.
 */
export function fichiersAReprendre(
  p: EtatProduction,
  scenesManquantes: string[],
  images: { nom: string; cout: number }[],
  musiques: { nom: string; cout: number }[]
): { images: Record<string, { nom: string; cout: number }>; musique?: { nom: string; cout: number } } {
  const connus = new Set(Object.values(p.images).map((i) => i.fichier));
  const res: Record<string, { nom: string; cout: number }> = {};
  for (const id of scenesManquantes) {
    const candidats = images.filter((f) => f.nom.startsWith(`image-${id}-`) && !connus.has(f.nom)).sort((a, b) => instant(b.nom) - instant(a.nom));
    if (candidats[0]) res[id] = candidats[0];
  }
  const m = !p.musique ? musiques.sort((a, b) => instant(b.nom) - instant(a.nom))[0] : undefined;
  return { images: res, ...(m ? { musique: m } : {}) };
}
