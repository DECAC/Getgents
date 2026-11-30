import { NextResponse } from "next/server";
import { requireUserWithQuota } from "@/lib/server/gentGuard";
import { lireFichier, lireProjet } from "@/lib/server/publicisteProjets";
import { ecrireStoryboard } from "@/lib/server/publicisteDirection";
import { idValide, refusPubliciste } from "@/lib/server/routePubliciste";
import { JEUX_VOIX, MA_VOIX, VOIX_GEMINI } from "@/lib/publicisteDirection";
import { consigneRevision, consigneStoryboard, messageAvecCroquis, validerScenes, type ContexteStoryboard, type Scene } from "@/lib/publicisteStoryboard";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Publiciste, lot 4 : écrire le storyboard, ou le RÉVISER d'après les
 * corrections et remarques de l'auteur. Rien n'est écrit ici : la page range
 * la proposition (une révision n'est appliquée qu'après son accord).
 * La révision part des scènes envoyées par la page (avec les corrections pas
 * encore enregistrées) ; le contexte (brief, choix) est relu dans le projet.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const garde = await requireUserWithQuota("llm");
  if (!garde.ok) return garde.response;
  const { id } = await params;
  if (!idValide(id)) return NextResponse.json({ error: "id_invalide" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const reviser = body?.mode === "reviser";
  const scenes = reviser ? validerScenes(body?.scenes) : null;
  if (reviser && !scenes) return NextResponse.json({ error: "scenes_invalides" }, { status: 400 });
  const commentaire = typeof body?.commentaire === "string" ? body.commentaire.trim().slice(0, 2000) : "";

  const projet = await lireProjet(garde.value.user.id, id);
  if (!projet.ok) return refusPubliciste(projet.cause);
  const { etat } = projet;
  const v = etat.direction?.visuel?.visuel?.find((p) => p.id === etat.choix.visuel);
  const m = etat.direction?.musique?.musique?.find((p) => p.id === etat.choix.musique);
  const voix = etat.choix.voix === MA_VOIX ? "la voix de l'auteur lui-même" : VOIX_GEMINI.find((x) => x.id === etat.choix.voix)?.nom;
  const c: ContexteStoryboard = {
    ...(v ? { univers: { nom: v.nom, desc: v.desc } } : {}),
    ...(m ? { musique: { nom: m.nom, ressenti: m.ressenti } } : {}),
    ...(voix ? { voix } : {}),
    ...(etat.voix?.jeu ? { jeu: JEUX_VOIX.find((j) => j.id === etat.voix?.jeu)?.nom } : {}),
  };
  // Révision : le Publiciste REGARDE les croquis actuels (vécu : « retire la
  // tour Eiffel » → « je ne la vois pas », elle n'existait que sur les dessins).
  const images = reviser ? await croquisEnDataUrl(garde.value.user.id, id, scenes!) : [];
  const avecCroquis = images.some(Boolean);
  const consigne = reviser
    ? avecCroquis
      ? messageAvecCroquis(consigneRevision(etat.fiche, c, scenes!, commentaire, true), scenes!, images)
      : consigneRevision(etat.fiche, c, scenes!, commentaire)
    : consigneStoryboard(etat.fiche, c);
  const r = await ecrireStoryboard(garde.value.ctx, consigne, reviser);
  if (!r.ok) return NextResponse.json({ error: "storyboard_echec", message: r.erreur }, { status: r.statut });
  return NextResponse.json({ bulle: r.bulle, scenes: r.scenes, cout: r.cout });
}

/**
 * Les croquis des scènes, lus dans le projet et joints en data URL (le modèle
 * n'a pas à aller chercher une adresse signée). Un croquis illisible est
 * simplement absent : la révision se fait alors sur le texte de cette scène.
 */
async function croquisEnDataUrl(owner: string, projetId: string, scenes: Scene[]): Promise<(string | null)[]> {
  return Promise.all(
    scenes.slice(0, 20).map(async (s) => {
      if (!s.croquis) return null;
      try {
        const f = await lireFichier(owner, projetId, s.croquis);
        if (!f.ok) return null;
        let type: string;
        let octets: Uint8Array;
        if ("octets" in f) {
          type = f.type;
          octets = f.octets;
        } else {
          const res = await fetch(f.adresse, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
          if (!res.ok) return null;
          type = res.headers.get("content-type") ?? "image/jpeg";
          octets = new Uint8Array(await res.arrayBuffer());
        }
        if (!/^image\/(png|jpeg|webp)$/.test(type) || octets.length > 4_000_000) return null;
        return `data:${type};base64,${Buffer.from(octets).toString("base64")}`;
      } catch {
        return null;
      }
    })
  );
}
