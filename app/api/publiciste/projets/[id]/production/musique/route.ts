import { NextResponse } from "next/server";
import { requireUserWithQuota } from "@/lib/server/gentGuard";
import { enregistrerFichier, lireProjet } from "@/lib/server/publicisteProjets";
import { genererExtraitMusique } from "@/lib/server/publicisteDirection";
import { idValide, refusPubliciste } from "@/lib/server/routePubliciste";
import { MODELE_MUSIQUE_COMPLETE, nomFichierMusiqueComplete, promptMusiqueComplete } from "@/lib/publicisteProduction";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Production : la musique COMPLÈTE (Lyria 3 Pro) sur la piste choisie,
 * relue dans le projet. Sa durée n'est pas maîtrisée (mesuré : ~50 s
 * demandées, 71,7 s rendues) : on demande « au moins » la durée du film,
 * et le montage coupe avec un fondu.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const garde = await requireUserWithQuota("llm");
  if (!garde.ok) return garde.response;
  const { id } = await params;
  if (!idValide(id)) return NextResponse.json({ error: "id_invalide" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const duree = Math.min(180, Math.max(15, Number(body?.duree) || 60));

  const owner = garde.value.user.id;
  const projet = await lireProjet(owner, id);
  if (!projet.ok) return refusPubliciste(projet.cause);
  const { etat } = projet;
  if (!etat.valide) return NextResponse.json({ error: "non_valide", message: "Validez d'abord la direction." }, { status: 409 });
  const m = etat.direction?.musique;
  const piste = m?.musique?.find((p) => p.id === etat.choix.musique) ?? m?.musique?.find((p) => p.id === m.recommandee);
  if (!piste) return NextResponse.json({ error: "sans_musique", message: "Choisissez d'abord une musique." }, { status: 409 });

  const r = await genererExtraitMusique(garde.value.ctx, promptMusiqueComplete(piste.demande, piste.ressenti, duree), MODELE_MUSIQUE_COMPLETE);
  if (!r.ok) return NextResponse.json({ error: "musique_echec", message: r.erreur }, { status: r.statut });
  const nom = nomFichierMusiqueComplete();
  const e = await enregistrerFichier(owner, id, nom, "audio/mpeg", r.octets, r.cout);
  if (!e.ok) return refusPubliciste(e.cause);
  return NextResponse.json({ nom, cout: r.cout });
}
