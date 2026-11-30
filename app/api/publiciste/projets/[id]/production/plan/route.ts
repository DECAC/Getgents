import { NextResponse } from "next/server";
import { requireUserWithQuota } from "@/lib/server/gentGuard";
import { lireProjet } from "@/lib/server/publicisteProjets";
import { appelJson } from "@/lib/server/publicisteDirection";
import { idValide, refusPubliciste } from "@/lib/server/routePubliciste";
import { consignePlanImages, validerPlan } from "@/lib/publicisteProduction";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Production : le PLAN des images finales (un appel). Il tranche « dessin »
 * ou « photo » par scène et écrit une bible commune (personnages, lieux,
 * technique) — sans quoi l'univers « dessin puis photo » mélangeait les deux
 * dans chaque image (vu le 30/11). Lu dans le projet : brief, univers,
 * palette, scènes. Réservé à un projet VALIDÉ.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const garde = await requireUserWithQuota("llm");
  if (!garde.ok) return garde.response;
  const { id } = await params;
  if (!idValide(id)) return NextResponse.json({ error: "id_invalide" }, { status: 400 });
  const projet = await lireProjet(garde.value.user.id, id);
  if (!projet.ok) return refusPubliciste(projet.cause);
  const { etat } = projet;
  const scenes = etat.storyboard?.scenes ?? [];
  if (!etat.valide || !scenes.length) return NextResponse.json({ error: "non_valide", message: "Validez d'abord la direction." }, { status: 409 });
  const v = etat.direction?.visuel?.visuel?.find((p) => p.id === etat.choix.visuel);
  const pal = etat.direction?.couleurs?.couleurs?.find((p) => p.id === etat.choix.couleurs);
  const consigne = consignePlanImages(etat.fiche, {
    ...(v ? { univers: { nom: v.nom, desc: v.desc } } : {}),
    ...(pal ? { palette: { nom: pal.nom, couleurs: pal.couleurs.map((c) => `${c.nom} ${c.hex}`) } } : {}),
  }, scenes, etat.livrable === "film-video");
  const ids = scenes.map((s) => s.id);
  const r = await appelJson(garde.value.ctx, consigne, (b) => validerPlan(b, ids), "plan_images");
  if (!r.ok) return NextResponse.json({ error: "plan_echec", message: r.erreur }, { status: r.statut });
  return NextResponse.json({ plan: r.valeur, cout: r.cout });
}
