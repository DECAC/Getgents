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
  scenes: Record<string, { nature: Nature; prompt: string }>;
}

export interface EtatProduction {
  /** Date du clic « Valider et lancer la production ». */
  lancee: string;
  plan?: PlanImages;
  images: Record<string, ImageFinale>;
  musique?: { fichier: string; cout: number };
  /** Tout ce qu'a coûté la production, images refaites comprises (le texte du plan aussi). */
  depense: number;
}

const txt = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const fichier = (v: unknown, prefixe: string) => (typeof v === "string" && new RegExp(`^${prefixe}-[a-z0-9-]{1,80}$`).test(v) ? v : undefined);
const montant = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(v, 1000) : undefined);
const ID = /^s[a-z0-9]{1,12}$/;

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
    scenes[id] = { nature: r.nature === "dessin" ? "dessin" : "photo", prompt };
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
  return {
    lancee,
    ...(plan ? { plan } : {}),
    images,
    ...(mf ? { musique: { fichier: mf, cout: montant(m!.cout) ?? 0 } } : {}),
    depense: montant(o.depense) ?? 0,
  };
}

export interface ContexteProduction {
  univers?: { nom: string; desc: string };
  palette?: { nom: string; couleurs: string[] };
}

/** Le plan des images : UN appel, qui tranche dessin / photo par scène et écrit une bible commune. */
export function consignePlanImages(fiche: FichePubliciste, c: ContexteProduction, scenes: Scene[]): string {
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
    "- Chaque « prompt » décrit l'image seule, concrètement : cadrage, action, lumière, matières. Aucun texte lisible, aucun logo, aucune bulle, aucune marque réelle. Jamais de rendu lisse ou « image de synthèse ».\n\n" +
    'Format : {"bible": "…", "scenes": [{"id": "id de la scène", "nature": "dessin" | "photo", "prompt": "…"}]}'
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
