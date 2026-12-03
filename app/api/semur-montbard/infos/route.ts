import { NextResponse } from "next/server";
import { ajouterJours, aujourdhuiParis } from "@/lib/covoit/horaires";
import { alerteMatin, moinsChere, NOM_CARBURANT, prixLisible, STATIONS } from "@/lib/covoit/infosRoute";
import { meteoTrajet, prixTrajet } from "@/lib/server/covoit/infosRoute";
import { compteConnecte, enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** GET ?jour=AAAA-MM-JJ : alerte météo du matin et prix du carburant choisi. */
export async function GET(req: Request) {
  return enveloppe(async () => {
    const moi = await compteConnecte();
    if (!moi) return erreur(401, "Connectez-vous.");
    const aujourdhui = aujourdhuiParis();
    const demande = new URL(req.url).searchParams.get("jour") ?? "";
    const jour = /^\d{4}-\d{2}-\d{2}$/.test(demande) && demande >= aujourdhui && demande <= ajouterJours(aujourdhui, 2) ? demande : ajouterJours(aujourdhui, 1);
    const [meteo, prix] = await Promise.all([meteoTrajet(), moi.carburant === "electrique" ? Promise.resolve([]) : prixTrajet()]);
    const alertes = meteo.map((h) => alerteMatin(jour, h)).filter((a) => a !== null);
    const route = alertes.find((a) => a.niveau === "alerte") ?? alertes[0] ?? null;
    const c = moi.carburant;
    const meilleure = moinsChere(prix, c);
    return NextResponse.json({
      jour,
      route,
      carburant:
        c === "electrique" || !meilleure
          ? null
          : {
              nom: NOM_CARBURANT[c],
              meilleure: { nom: meilleure.nom, prix: prixLisible(meilleure.prix) },
              // Toutes les stations lues qui vendent ce carburant, de la moins chère à la plus chère ;
              // puis celles du trajet sans prix déclaré pour lui (« — »).
              stations: [
                ...prix
                  .filter((p) => p.prix[c] !== undefined)
                  .sort((x, y) => x.prix[c]! - y.prix[c]!)
                  .map((p) => ({ nom: p.nom, prix: prixLisible(p.prix[c]!) })),
                ...STATIONS.filter((s) => !prix.some((p) => p.id === s.id && p.prix[c] !== undefined)).map((s) => ({ nom: s.nom, prix: null })),
              ],
              maj: prix.map((p) => p.maj).filter((m): m is string => !!m).sort().pop() ?? null,
            },
    });
  });
}
