import { POINTS_METEO, lireOpenMeteo, rapprocherStations, type HeureMeteo, type PrixStation } from "@/lib/covoit/infosRoute";
import { fetchAvecDelai } from "@/lib/delaiFetch";

/**
 * Semur-Montbard — lectures réseau du bandeau : Open-Meteo (sans clé) et le
 * flux officiel des prix des carburants (data.economie.gouv.fr, sans clé).
 * Gardées 30 min en mémoire de l'instance : le bandeau s'affiche à chaque
 * ouverture, la source n'a pas à être appelée à chaque fois.
 *
 * NON vérifié d'ici : le réseau de l'agent refuse ces deux hôtes. Un échec
 * rend « pas d'information », jamais une erreur pour le voyageur
 * (`getgents:semur-montbard infos_echouees`).
 */

const DUREE_CACHE_MS = 30 * 60 * 1000;
const DELAI_MS = 6000;

interface Cache<T> { valeur: T; le: number }
const caches = (): { meteo?: Cache<HeureMeteo[][]>; prix?: Cache<PrixStation[]> } => {
  const g = globalThis as unknown as { __covoitInfos?: { meteo?: Cache<HeureMeteo[][]>; prix?: Cache<PrixStation[]> } };
  return (g.__covoitInfos ??= {});
};

async function lireJson(url: string): Promise<unknown> {
  const r = await fetchAvecDelai(DELAI_MS)(url, { cache: "no-store", headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** Une liste d'heures par point (Semur, Montbard). */
export async function meteoTrajet(): Promise<HeureMeteo[][]> {
  const c = caches();
  if (c.meteo && Date.now() - c.meteo.le < DUREE_CACHE_MS) return c.meteo.valeur;
  try {
    const valeur = await Promise.all(
      POINTS_METEO.map(async (p) =>
        lireOpenMeteo(
          await lireJson(
            `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}` +
              "&hourly=temperature_2m,precipitation,weather_code&timezone=Europe%2FParis&past_days=1&forecast_days=3"
          )
        )
      )
    );
    c.meteo = { valeur, le: Date.now() };
    return valeur;
  } catch (e) {
    console.error(JSON.stringify({ tag: "getgents:semur-montbard", event: "infos_echouees", source: "meteo", detail: (e as Error).message }));
    return c.meteo?.valeur ?? [];
  }
}

const URL_PRIX =
  "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records" +
  "?where=" + encodeURIComponent('cp in ("21140","21500")') + "&limit=100";

export async function prixTrajet(): Promise<PrixStation[]> {
  const c = caches();
  if (c.prix && Date.now() - c.prix.le < DUREE_CACHE_MS) return c.prix.valeur;
  try {
    const brut = (await lireJson(URL_PRIX)) as { results?: unknown[] };
    const lus = Array.isArray(brut.results) ? brut.results : [];
    const valeur = rapprocherStations(lus);
    // Une ligne par relecture (toutes les 30 min au plus) : ce que le flux a rendu et ce qui a
    // été reconnu. Adresses de stations-service = données publiques, rien de personnel.
    console.log(
      JSON.stringify({
        tag: "getgents:semur-montbard",
        event: "carburant_lu",
        enregistrements: lus.length,
        avecPrix: valeur.length,
        reconnues: valeur.filter((v) => v.connue).map((v) => v.id),
        nonReconnues: valeur.filter((v) => !v.connue).map((v) => v.nom),
        champs: lus[0] && typeof lus[0] === "object" ? Object.keys(lus[0] as object).filter((k) => /prix|maj|adresse|ville|cp/.test(k)) : [],
      })
    );
    if (!valeur.length) console.error(JSON.stringify({ tag: "getgents:semur-montbard", event: "infos_echouees", source: "carburant", detail: `aucun prix lu sur ${lus.length} enregistrements` }));
    c.prix = { valeur, le: Date.now() };
    return valeur;
  } catch (e) {
    console.error(JSON.stringify({ tag: "getgents:semur-montbard", event: "infos_echouees", source: "carburant", detail: (e as Error).message }));
    return c.prix?.valeur ?? [];
  }
}
