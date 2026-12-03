import { NextResponse } from "next/server";
import { compteConnecte, enveloppe, erreur, etatPour } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** GET : le profil et les trajets des 8 prochains jours, vus par ce voyageur. */
export async function GET() {
  return enveloppe(async () => {
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    return NextResponse.json({ compte: moi, ...(moi.complet ? await etatPour(moi) : {}) });
  });
}
