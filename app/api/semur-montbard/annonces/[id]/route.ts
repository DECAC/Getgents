import { NextResponse, after } from "next/server";
import { annulerAnnonce, accordsDe, comptesParIds, lireAnnonce } from "@/lib/server/covoit/stockage";
import { prevenirAnnonceAnnulee } from "@/lib/server/covoit/notifications";
import { compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** DELETE : l'auteur retire son annonce ; ceux qui avaient demandé ou obtenu une place sont prévenus. */
export async function DELETE(_req: Request, props: { params: Promise<{ id: string }> }) {
  return enveloppe(async () => {
    const { id } = await props.params;
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    const annonce = await lireAnnonce(id);
    if (!annonce || annonce.annulee || !(await annulerAnnonce(id, moi.id))) return erreur(404, "Annonce introuvable.");
    const accords = await accordsDe([id]);
    const comptes = await comptesParIds(accords.map((a) => a.compteId));
    after(() => prevenirAnnonceAnnulee(annonce, moi, accords, comptes));
    return NextResponse.json({ ok: true });
  });
}
