import { NextResponse } from "next/server";
import { basculerSuivi, trainConnu } from "@/lib/covoit/regles";
import { enregistrerSuivis } from "@/lib/server/covoit/stockage";
import { compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** PUT { trainId, suivre } : la cloche d'un train — un e-mail dès qu'une place ou une demande y apparaît. */
export async function PUT(req: Request) {
  return enveloppe(async () => {
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    const corps = (await req.json().catch(() => null)) as { trainId?: unknown; suivre?: unknown } | null;
    const trainId = trainConnu(corps?.trainId);
    if (!trainId) return erreur(400, "Train inconnu.");
    const compte = await enregistrerSuivis(moi.id, basculerSuivi(moi.trainsSuivis, trainId, corps?.suivre !== false));
    if (!compte) return erreur(401, "Connectez-vous.");
    return NextResponse.json({ compte });
  });
}
