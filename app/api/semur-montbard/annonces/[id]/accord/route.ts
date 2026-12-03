import { NextResponse, after } from "next/server";
import { accordActif, placesRestantes } from "@/lib/covoit/regles";
import { accordsDe, demanderAccord, lireCompte } from "@/lib/server/covoit/stockage";
import { prevenirDemande } from "@/lib/server/covoit/notifications";
import { annonceActive, compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * POST : demander une place (offre) ou proposer d'emmener (demande). L'auteur
 * est prévenu ; les numéros ne s'échangent qu'à son accord.
 */
export async function POST(_req: Request, props: { params: Promise<{ id: string }> }) {
  return enveloppe(async () => {
    const { id } = await props.params;
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    if (!moi.complet) return erreur(400, "Complétez d'abord votre profil.");
    const annonce = await annonceActive(id);
    if (!annonce) return erreur(404, "Cette annonce n'est plus d'actualité.");
    if (annonce.compteId === moi.id) return erreur(400, "C'est votre annonce.");
    if (annonce.sorte === "demande" && moi.role === "passager") return erreur(400, "Votre profil indique que vous ne conduisez pas.");
    const accords = await accordsDe([id]);
    const mien = accords.find((a) => a.compteId === moi.id);
    if (mien && accordActif(mien)) return erreur(409, "Votre demande est déjà envoyée.");
    if (annonce.sorte === "offre" && (placesRestantes(annonce, accords) ?? 0) <= 0) return erreur(409, "Plus de place libre sur ce trajet.");
    if (annonce.sorte === "demande" && accords.some((a) => a.statut === "acceptee")) return erreur(409, "Cette personne a déjà trouvé une place.");
    const accord = await demanderAccord(id, moi.id);
    const auteur = await lireCompte(annonce.compteId);
    if (auteur) after(() => prevenirDemande(annonce, auteur, moi));
    return NextResponse.json({ accord: { id: accord.id, statut: accord.statut } });
  });
}
