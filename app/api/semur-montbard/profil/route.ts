import { NextResponse } from "next/server";
import { lireProfil } from "@/lib/covoit/regles";
import { enregistrerProfil, supprimerCompte } from "@/lib/server/covoit/stockage";
import { effacerSession, enveloppe, erreur, idConnecte } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** PUT { prenom, telephone, notifEmail } : la « Dernière étape » de l'inscription, puis le profil. */
export async function PUT(req: Request) {
  return enveloppe(async () => {
    const id = await idConnecte();
    if (!id) return erreur(401, "Connectez-vous.");
    const lu = lireProfil(await req.json().catch(() => null));
    if (!lu.ok) return erreur(400, lu.erreur);
    const compte = await enregistrerProfil(id, lu.valeur);
    if (!compte) return erreur(401, "Connectez-vous.");
    return NextResponse.json({ compte });
  });
}

/** DELETE : supprime le compte, ses annonces et ses accords. */
export async function DELETE() {
  return enveloppe(async () => {
    const id = await idConnecte();
    if (!id) return erreur(401, "Connectez-vous.");
    await supprimerCompte(id);
    console.log(JSON.stringify({ tag: "getgents:semur-montbard", event: "compte_supprime" }));
    return effacerSession(NextResponse.json({ ok: true }));
  });
}
