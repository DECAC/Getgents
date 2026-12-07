import { NextResponse } from "next/server";
import { compteConnecte, enveloppe, etatPour } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * GET : les trajets des 8 prochains jours. OUVERTE (parcours allégé, 07/12) :
 * sans session, on voit ce que voit tout le monde — prénom, train, heure,
 * commune ; jamais un numéro ni une adresse (`vueAnnonce`). Avec session, le
 * compte en plus, et ses propres annonces et accords.
 */
export async function GET() {
  return enveloppe(async () => {
    const moi = await compteConnecte();
    return NextResponse.json({ compte: moi, ...(await etatPour(moi)) });
  });
}
