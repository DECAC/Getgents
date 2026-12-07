import { NextResponse, after } from "next/server";
import { lireModification } from "@/lib/covoit/regles";
import { annulerAnnonce, accordsDe, comptesParIds, lireAnnonce, modifierAnnonce } from "@/lib/server/covoit/stockage";
import { prevenirAnnonceAnnulee, prevenirModification } from "@/lib/server/covoit/notifications";
import { annonceActive, compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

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

/**
 * PATCH { places, depart, adresse } : l'auteur modifie son offre. Les
 * passagers déjà acceptés sont prévenus par e-mail si l'heure ou le lieu change.
 */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  return enveloppe(async () => {
    const { id } = await props.params;
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    const annonce = await annonceActive(id);
    if (!annonce || annonce.compteId !== moi.id) return erreur(404, "Annonce introuvable.");
    if (annonce.sorte !== "offre") return erreur(400, "Une demande n'a rien à modifier : retirez-la et publiez-en une autre.");
    const acceptes = (await accordsDe([id])).filter((a) => a.statut === "acceptee");
    const lu = lireModification(await req.json().catch(() => null), acceptes.length);
    if (!lu.ok) return erreur(400, lu.erreur);
    if (!(await modifierAnnonce(id, moi.id, lu.valeur))) return erreur(404, "Annonce introuvable.");
    const m = lu.valeur;
    if (acceptes.length && (m.depart !== annonce.depart || m.adresse !== annonce.adresse)) {
      const passagers = Array.from((await comptesParIds(acceptes.map((a) => a.compteId))).values());
      after(() => prevenirModification({ ...annonce, ...m }, moi, passagers));
    }
    return NextResponse.json({ ok: true });
  });
}
