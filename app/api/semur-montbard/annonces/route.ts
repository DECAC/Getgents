import { NextResponse, after } from "next/server";
import { aujourdhuiParis } from "@/lib/covoit/horaires";
import { ANNONCES_MAX, basculerSuivi, lireLot, type Annonce } from "@/lib/covoit/regles";
import { creerAnnonce, enregistrerSuivis, nbAnnoncesActives } from "@/lib/server/covoit/stockage";
import { prevenirNouvelleAnnonce } from "@/lib/server/covoit/notifications";
import { compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * POST { annonces: [...] } (ou une seule annonce, forme d'avant) : publie des
 * allers et des retours, sur un ou plusieurs jours (`lireLot`). Tout est
 * vérifié AVANT de créer quoi que ce soit : jamais un aller publié sans son
 * retour refusé.
 * Une DEMANDE fait suivre son train (cloche) : on est prévenu dès qu'une place
 * y apparaît. Les personnes concernées sont prévenues après la réponse.
 */
export async function POST(req: Request) {
  return enveloppe(async () => {
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    if (!moi.complet) return erreur(400, "Indiquez d'abord votre prénom et votre téléphone.");
    const aujourdhui = aujourdhuiParis();
    const corps = (await req.json().catch(() => null)) as { annonces?: unknown } | null;
    const brutes = Array.isArray(corps?.annonces) ? corps.annonces : [corps];
    const lot = lireLot(brutes, aujourdhui);
    if (!lot.ok) return erreur(400, lot.erreur);
    const saisies = lot.valeur;
    if ((await nbAnnoncesActives(moi.id, aujourdhui)) + saisies.length > ANNONCES_MAX)
      return erreur(409, `Vous avez déjà ${ANNONCES_MAX} annonces à venir, ou presque.`);
    const creees: Annonce[] = [];
    for (const x of saisies) creees.push(await creerAnnonce(moi.id, x));
    let suivis = moi.trainsSuivis;
    if (saisies[0].sorte === "demande") {
      for (const x of saisies) suivis = basculerSuivi(suivis, x.trainId, true);
      if (suivis.join() !== moi.trainsSuivis.join()) await enregistrerSuivis(moi.id, suivis);
    }
    after(async () => {
      for (const a of creees) await prevenirNouvelleAnnonce(a, moi);
    });
    return NextResponse.json({ annonces: creees.map((a) => ({ id: a.id })) });
  });
}
