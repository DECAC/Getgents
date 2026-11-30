import { NextResponse } from "next/server";
import { listerFichiers } from "@/lib/server/publicisteProjets";
import { auteurPubliciste, idValide, refusPubliciste } from "@/lib/server/routePubliciste";

export const dynamic = "force-dynamic";

/**
 * Les fichiers déjà générés d'un projet, par préfixe (`?prefixe=image-` ou
 * `musique-complete-`). Sert à la REPRISE de la production : un onglet fermé
 * pendant une génération laisse le fichier rangé (et payé) sans que l'état
 * du projet le sache — on le reprend au lieu de le repayer.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await auteurPubliciste();
  if ("refus" in a) return a.refus;
  const { id } = await params;
  const prefixe = new URL(req.url).searchParams.get("prefixe") ?? "";
  if (!idValide(id) || !/^(image|musique-complete|video)-$/.test(prefixe)) return NextResponse.json({ error: "adresse_invalide" }, { status: 400 });
  const r = await listerFichiers(a.userId, id, prefixe);
  if (!r.ok) return refusPubliciste(r.cause);
  return NextResponse.json({ fichiers: r.fichiers });
}
