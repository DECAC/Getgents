import { NextResponse, after } from "next/server";
import { aujourdhuiParis } from "@/lib/covoit/horaires";
import { ANNONCES_MAX, lireAnnonce } from "@/lib/covoit/regles";
import { creerAnnonce, nbAnnoncesActives } from "@/lib/server/covoit/stockage";
import { prevenirNouvelleAnnonce } from "@/lib/server/covoit/notifications";
import { compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** POST : publie une offre ou une demande ; les personnes concernées sont prévenues après la réponse. */
export async function POST(req: Request) {
  return enveloppe(async () => {
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    if (!moi.complet) return erreur(400, "Complétez d'abord votre profil.");
    const aujourdhui = aujourdhuiParis();
    const lu = lireAnnonce(await req.json().catch(() => null), aujourdhui);
    if (!lu.ok) return erreur(400, lu.erreur);
    if ((await nbAnnoncesActives(moi.id, aujourdhui)) >= ANNONCES_MAX) return erreur(409, `Vous avez déjà ${ANNONCES_MAX} annonces à venir.`);
    const annonce = await creerAnnonce(moi.id, lu.valeur);
    after(() => prevenirNouvelleAnnonce(annonce, moi));
    return NextResponse.json({ annonce: { id: annonce.id } });
  });
}
