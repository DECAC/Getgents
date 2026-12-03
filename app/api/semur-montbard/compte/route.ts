import { NextResponse } from "next/server";
import { hacherMotDePasse, lireMotDePasse, lireNom, verifierMotDePasse } from "@/lib/covoit/motDePasse";
import { definirMotDePasse, hachageDe } from "@/lib/server/covoit/stockage";
import { compteConnecte, effacerVerif, enveloppe, erreur, poserSession, verifValide } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * PUT { motDePasse, prenom?, nom?, motDePasseActuel? } : choisit ou change le
 * mot de passe (avec prénom et nom à l'inscription).
 *
 * Sans l'ancien mot de passe, seulement si le compte n'en a pas encore, ou si
 * l'adresse vient d'être prouvée par un code (inscription, oubli). Toutes les
 * autres sessions tombent ; celle-ci est reposée à la nouvelle version.
 */
export async function PUT(req: Request) {
  return enveloppe(async () => {
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const mdp = lireMotDePasse(corps?.motDePasse);
    if (!mdp.ok) return erreur(400, mdp.erreur);

    let identite: { prenom: string; nom: string } | undefined;
    if (corps?.prenom !== undefined || corps?.nom !== undefined) {
      const prenom = lireNom(corps?.prenom, "prénom");
      if (!prenom.ok) return erreur(400, prenom.erreur);
      const nom = lireNom(corps?.nom, "nom");
      if (!nom.ok) return erreur(400, nom.erreur);
      identite = { prenom: prenom.valeur, nom: nom.valeur };
    }

    const prouve = !moi.aMotDePasse || (await verifValide(moi.id));
    if (!prouve) {
      const actuel = typeof corps?.motDePasseActuel === "string" ? corps.motDePasseActuel : "";
      if (!actuel || !(await verifierMotDePasse(actuel, await hachageDe(moi.id)))) return erreur(400, "Mot de passe actuel incorrect.");
    }

    const compte = await definirMotDePasse(moi.id, await hacherMotDePasse(mdp.valeur), identite);
    if (!compte) return erreur(401, "Connectez-vous.");
    console.log(JSON.stringify({ tag: "getgents:semur-montbard", event: moi.aMotDePasse ? "mdp_change" : "mdp_choisi", inscription: !!identite }));
    return effacerVerif(poserSession(NextResponse.json({ compte }), compte.id, compte.sessionVersion));
  });
}
