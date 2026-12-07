import { NextResponse } from "next/server";
import { ajouterJours, aujourdhuiParis } from "@/lib/covoit/horaires";
import { alerteMatin, moinsChere, NOM_CARBURANT, NOM_COURT, prixLisible, STATIONS } from "@/lib/covoit/infosRoute";
import { meteoTrajet, prixTrajet } from "@/lib/server/covoit/infosRoute";
import { CARBURANTS, type Carburant } from "@/lib/covoit/regles";
import { enveloppe } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * GET ?jour=AAAA-MM-JJ&carburant=gazole|e10|sp98|electrique : alerte météo du
 * matin et prix du carburant. OUVERTE (07/12) : le carburant est choisi dans
 * le navigateur, sans compte ; météo et prix sont des données publiques, lues
 * en cache (lib/server/covoit/infosRoute.ts) — un visiteur ne déclenche pas
 * d'appel extérieur à chaque ouverture.
 */
export async function GET(req: Request) {
  return enveloppe(async () => {
    const aujourdhui = aujourdhuiParis();
    const params = new URL(req.url).searchParams;
    const c: Carburant = CARBURANTS.find((x) => x === params.get("carburant")) ?? "gazole";
    const demande = params.get("jour") ?? "";
    const jour = /^\d{4}-\d{2}-\d{2}$/.test(demande) && demande >= aujourdhui && demande <= ajouterJours(aujourdhui, 2) ? demande : ajouterJours(aujourdhui, 1);
    const [meteo, prix] = await Promise.all([meteoTrajet(), c === "electrique" ? Promise.resolve([]) : prixTrajet()]);
    const alertes = meteo.map((h) => alerteMatin(jour, h)).filter((a) => a !== null);
    const route = alertes.find((a) => a.niveau === "alerte") ?? alertes[0] ?? null;
    const meilleure = moinsChere(prix, c);
    return NextResponse.json({
      jour,
      route,
      choix: c,
      carburant:
        c === "electrique" || !meilleure
          ? null
          : {
              nom: NOM_CARBURANT[c],
              meilleure: { nom: NOM_COURT[meilleure.id] ?? meilleure.nom, prix: prixLisible(meilleure.prix) },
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
