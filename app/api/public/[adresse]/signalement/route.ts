import { NextResponse } from "next/server";
import { pagePubliqueParAdresse } from "@/lib/server/pagesPubliques";
import { recevoirSignalement } from "@/lib/server/signalementLecteur";
import { signalementsActifs } from "@/lib/server/signalementsPages";

/**
 * Signalement d'un lecteur depuis une page PUBLIQUE (`/p/<adresse>`). Mêmes
 * gardes de débit, de doublon et d'e-mail que sur un lien privé ; aucun lien
 * n'est rattaché (`jeton` nul).
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request, props: { params: Promise<{ adresse: string }> }) {
  const { adresse } = await props.params;
  const pub = await pagePubliqueParAdresse(adresse).catch(() => null);
  if (!pub) return NextResponse.json({ error: "Cette page n'est pas publiée." }, { status: 404 });
  if (!(await signalementsActifs(pub.page.id).catch(() => false)))
    return NextResponse.json({ error: "L'auteur ne reçoit pas de signalements sur cette page." }, { status: 409 });
  return recevoirSignalement(req, { pageId: pub.page.id, ownerId: pub.page.ownerId, titre: pub.page.titre, jeton: null });
}
