import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { nomCookie } from "@/lib/accesCode";
import { decisionAcces } from "@/lib/server/accesPartage";
import { lireArtefact } from "@/lib/server/artefactsPartages";
import { avecMessagesTraduits } from "@/lib/server/routeLecteur";
import { signalementsActifs } from "@/lib/server/signalementsPages";
import { recevoirSignalement } from "@/lib/server/signalementLecteur";

/**
 * Un LECTEUR envoie un signalement depuis le formulaire DESSINÉ par la page
 * (`window.getgents.signaler`, relayé par la page du lien). Mêmes gardes que
 * le document (lien valide, code validé si la page est protégée) ; plusieurs
 * signalements par lien, sans nom. Débit et doublons vérifiés dans la table.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

async function traiter(req: Request, props: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await props.params;
  const a = await lireArtefact(jeton).catch(() => null);
  if (!a?.pageId || !a.ownerId) return NextResponse.json({ error: "Ce lien n'existe pas ou a expiré." }, { status: 404 });
  if ((await decisionAcces(a, (await cookies()).get(nomCookie(a.jeton))?.value)) !== "ouvert")
    return NextResponse.json({ error: "Accès protégé : validez votre code." }, { status: 403 });
  if (!(await signalementsActifs(a.pageId).catch(() => false)))
    return NextResponse.json({ error: "L'auteur ne reçoit pas de signalements sur cette page." }, { status: 409 });
  return recevoirSignalement(req, { pageId: a.pageId, ownerId: a.ownerId, titre: a.titre, jeton: a.jeton });
}

/** Messages d'erreur dans la langue du lecteur (lot anglais 1). */
export const POST = avecMessagesTraduits(traiter);
