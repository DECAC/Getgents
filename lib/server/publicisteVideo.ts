/**
 * Publiciste, film VIDÉO : un plan Veo par scène, à partir de son image
 * finale (maquette `production-video.html`, validée le 30/11).
 *
 * L'API vidéo d'OpenRouter est ASYNCHRONE (essai du 30/11) :
 * `POST /api/v1/videos` rend un identifiant de travail, qu'on interroge
 * ensuite (`GET /api/v1/videos/<id>`) jusqu'à `completed`, avec
 * `unsigned_urls` (le fichier, lu avec la clé) et `usage.cost`. Le travail
 * prend ~2 minutes : c'est la PAGE qui interroge, toutes les 10 s, par une
 * route courte — aucune fonction n'attend deux minutes, et l'identifiant,
 * gardé dans le projet, survit à un onglet fermé.
 */
import { enTetesOpenRouter, type ContexteLlm } from "@/lib/server/openRouterKey";
import { JOB_VIDEO, MODELES_VIDEO, type QualitePlan } from "@/lib/publicisteProduction";

const BASE = (process.env.OPENROUTER_API_URL ?? "https://openrouter.ai/api/v1/chat/completions").replace(/\/chat\/completions$/, "");
/** Un plan Veo 1080p de 8 s pèse jusqu'à ~30 Mo (19,7 Mo mesurés pour 6 s, le 30/11). */
export const POIDS_MAX_VIDEO = 48 * 1024 * 1024;

function journal(event: string, donnees: Record<string, unknown>) {
  console.log(JSON.stringify({ tag: "getgents:publiciste", event, ...donnees }));
}

export type ResultatSoumission = { ok: true; job: string } | { ok: false; erreur: string; statut: number };

/** Confie un plan à Veo. `image` : la première image du plan, en data URL. */
export async function soumettrePlan(ctx: ContexteLlm, qualite: QualitePlan, duree: number, prompt: string, image: string): Promise<ResultatSoumission> {
  if (!ctx.cle) return { ok: false, erreur: "Aucune clé de modèle disponible.", statut: 503 };
  const corps = {
    model: MODELES_VIDEO[qualite],
    prompt,
    resolution: "1080p",
    aspect_ratio: "9:16",
    duration: duree,
    generate_audio: false,
    frame_images: [{ type: "image_url", image_url: { url: image }, frame_type: "first_frame" }],
  };
  let res: Response;
  try {
    res = await fetch(`${BASE}/videos`, { method: "POST", headers: enTetesOpenRouter(ctx.cle), body: JSON.stringify(corps), cache: "no-store", signal: AbortSignal.timeout(60_000) });
  } catch (e) {
    journal("video_soumission_echec", { cause: (e as Error).name });
    return { ok: false, erreur: "Le service vidéo ne répond pas. Réessayez.", statut: 502 };
  }
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || typeof j?.id !== "string" || !JOB_VIDEO.test(j.id)) {
    const message = typeof (j?.error as Record<string, unknown> | undefined)?.message === "string" ? String((j!.error as Record<string, unknown>).message).slice(0, 160) : "";
    journal("video_refus", { statut: res.status, qualite, message });
    return {
      ok: false,
      erreur: res.status === 402 ? "Crédit insuffisant chez le fournisseur de vidéo." : `Le service vidéo a refusé le plan (réf. ${res.status}).`,
      statut: res.status === 402 || res.status === 403 ? 503 : 502,
    };
  }
  journal("video_soumise", { qualite, duree });
  return { ok: true, job: j.id };
}

export type EtatTravail =
  | { statut: "en_cours" }
  | { statut: "fait"; octets: Uint8Array; cout: number }
  | { statut: "echec"; erreur: string };

/** Où en est un plan ; s'il est fini, le fichier MP4 et son coût réel. */
export async function suivrePlan(ctx: ContexteLlm, job: string): Promise<EtatTravail> {
  if (!ctx.cle) return { statut: "echec", erreur: "Aucune clé de modèle disponible." };
  if (!JOB_VIDEO.test(job)) return { statut: "echec", erreur: "Travail inconnu." };
  let j: Record<string, unknown> | null;
  try {
    const r = await fetch(`${BASE}/videos/${encodeURIComponent(job)}`, { headers: enTetesOpenRouter(ctx.cle), cache: "no-store", signal: AbortSignal.timeout(20_000) });
    j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (r.status === 404) return { statut: "echec", erreur: "Le fournisseur ne connaît plus ce plan." };
    if (!r.ok) return { statut: "en_cours" }; // une panne passagère : la page réinterroge
  } catch {
    return { statut: "en_cours" };
  }
  const statut = j?.status;
  if (statut === "failed" || statut === "cancelled" || statut === "expired") {
    const err = j?.error;
    const message = typeof err === "string" ? err : typeof (err as Record<string, unknown> | undefined)?.message === "string" ? String((err as Record<string, unknown>).message) : "";
    journal("video_echec", { statut, message: message.slice(0, 160) });
    return { statut: "echec", erreur: message ? `Le plan n'a pas pu être filmé (${message.slice(0, 120)}).` : "Le plan n'a pas pu être filmé." };
  }
  if (statut !== "completed") return { statut: "en_cours" };
  const url = Array.isArray(j?.unsigned_urls) ? (j!.unsigned_urls as unknown[]).find((u): u is string => typeof u === "string") : undefined;
  if (!url) return { statut: "echec", erreur: "Le plan est fini, mais son fichier manque." };
  const cout = Number((j?.usage as Record<string, unknown> | undefined)?.cost ?? 0) || 0;
  try {
    // L'adresse d'OpenRouter exige la clé ; une autre adresse est lue sans elle.
    const surOpenRouter = url.startsWith(BASE.replace(/\/api\/v1$/, ""));
    const r = await fetch(url, { headers: surOpenRouter ? enTetesOpenRouter(ctx.cle) : undefined, cache: "no-store", signal: AbortSignal.timeout(60_000) });
    if (!r.ok) return { statut: "en_cours" };
    const octets = new Uint8Array(await r.arrayBuffer());
    if (octets.length > POIDS_MAX_VIDEO) return { statut: "echec", erreur: `Le plan pèse ${Math.round(octets.length / 1e6)} Mo, au-delà de ce que le projet peut ranger.` };
    journal("video_faite", { octets: octets.length, cout });
    return { statut: "fait", octets, cout };
  } catch {
    return { statut: "en_cours" };
  }
}
