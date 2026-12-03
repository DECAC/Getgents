import { NextResponse, after } from "next/server";
import { placesRestantes } from "@/lib/covoit/regles";
import { accordsDe, changerStatut, lireAccord, lireCompte } from "@/lib/server/covoit/stockage";
import { prevenirAnnulation, prevenirReponse } from "@/lib/server/covoit/notifications";
import { annonceActive, compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * PATCH { action } :
 *  - accepter / refuser : l'AUTEUR de l'annonce, sur un accord envoyé ;
 *  - annuler : l'une ou l'autre partie, sur un accord envoyé ou accepté.
 */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  return enveloppe(async () => {
    const { id } = await props.params;
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    const action = ((await req.json().catch(() => null)) as { action?: unknown } | null)?.action;
    const accord = await lireAccord(id);
    const annonce = accord ? await annonceActive(accord.annonceId) : null;
    if (!accord || !annonce) return erreur(404, "Ce trajet n'est plus d'actualité.");
    const estAuteur = annonce.compteId === moi.id;
    const estDemandeur = accord.compteId === moi.id;
    if (!estAuteur && !estDemandeur) return erreur(404, "Ce trajet n'est plus d'actualité.");
    const auteur = estAuteur ? moi : await lireCompte(annonce.compteId);
    const demandeur = estDemandeur ? moi : await lireCompte(accord.compteId);
    if (!auteur || !demandeur) return erreur(404, "Ce trajet n'est plus d'actualité.");

    if (action === "accepter" || action === "refuser") {
      if (!estAuteur) return erreur(403, "Seul l'auteur de l'annonce peut répondre.");
      if (action === "accepter") {
        const accords = await accordsDe([annonce.id]);
        if (annonce.sorte === "offre" && (placesRestantes(annonce, accords) ?? 0) <= 0) return erreur(409, "Toutes vos places sont déjà prises.");
        if (annonce.sorte === "demande" && accords.some((a) => a.statut === "acceptee")) return erreur(409, "Vous avez déjà accepté un conducteur.");
      }
      const ok = await changerStatut(id, ["envoyee"], action === "accepter" ? "acceptee" : "refusee");
      if (!ok) return erreur(409, "Cette demande a changé entre-temps : rechargez.");
      after(() => prevenirReponse(annonce, auteur, demandeur, action === "accepter"));
      return NextResponse.json({ ok: true });
    }
    if (action === "annuler") {
      const etaitAccepte = accord.statut === "acceptee";
      const ok = await changerStatut(id, ["envoyee", "acceptee"], "annulee");
      if (!ok) return erreur(409, "Cette demande a changé entre-temps : rechargez.");
      // Seule une place CONVENUE prévient l'autre : une demande retirée avant réponse ne dérange personne.
      if (etaitAccepte || estAuteur) after(() => prevenirAnnulation(annonce, moi, estAuteur ? demandeur : auteur));
      return NextResponse.json({ ok: true });
    }
    return erreur(400, "Action inconnue.");
  });
}
