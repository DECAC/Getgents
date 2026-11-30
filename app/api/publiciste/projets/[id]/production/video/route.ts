import { NextResponse } from "next/server";
import { requireUserWithQuota } from "@/lib/server/gentGuard";
import { contexteForUser } from "@/lib/server/openRouterKey";
import { enregistrerFichier, lireFichier, lireProjet } from "@/lib/server/publicisteProjets";
import { soumettrePlan, suivrePlan } from "@/lib/server/publicisteVideo";
import { auteurPubliciste, idValide, refusPubliciste } from "@/lib/server/routePubliciste";
import { DUREES_VEO, JOB_VIDEO, nomFichierVideo, promptPlanVideo, validerPlan } from "@/lib/publicisteProduction";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const SCENE = /^s[a-z0-9]{1,12}$/;

/**
 * Film vidéo : confier le plan d'UNE scène à Veo (POST), puis savoir où il
 * en est (GET ?job=…&scene=…). Le plan part de l'image finale de la scène,
 * nommée par la page (elle vient peut-être d'être faite, pas encore
 * enregistrée) et lue dans les fichiers DE CE PROJET seulement.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const garde = await requireUserWithQuota("video");
  if (!garde.ok) return garde.response;
  const { id } = await params;
  if (!idValide(id)) return NextResponse.json({ error: "id_invalide" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const scene = typeof body?.scene === "string" && SCENE.test(body.scene) ? body.scene : null;
  const image = typeof body?.image === "string" && scene && body.image.startsWith(`image-${scene}-`) && /^[a-z0-9-]{1,90}$/.test(body.image) ? body.image : null;
  const qualite = body?.qualite === "soigne" ? "soigne" : "std";
  const duree = DUREES_VEO.find((d) => d === body?.duree);
  const remarque = typeof body?.remarque === "string" ? body.remarque.trim().slice(0, 400) : "";
  if (!scene || !image || !duree) return NextResponse.json({ error: "plan_invalide" }, { status: 400 });

  const owner = garde.value.user.id;
  const projet = await lireProjet(owner, id);
  if (!projet.ok) return refusPubliciste(projet.cause);
  if (!projet.etat.valide) return NextResponse.json({ error: "non_valide", message: "Validez d'abord la direction." }, { status: 409 });
  const plan = validerPlan(body?.plan) ?? projet.etat.production?.plan;
  const s = projet.etat.storyboard?.scenes.find((x) => x.id === scene);
  if (!plan?.scenes[scene] || !s) return NextResponse.json({ error: "scene_invalide" }, { status: 400 });

  // La première image, lue dans le projet, envoyée en data URL (le fournisseur n'a pas à suivre une adresse signée).
  const f = await lireFichier(owner, id, image);
  if (!f.ok) return refusPubliciste(f.cause);
  let type = "image/jpeg";
  let octets: Uint8Array;
  if ("octets" in f) {
    type = f.type;
    octets = f.octets;
  } else {
    const r = await fetch(f.adresse, { cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!r?.ok) return NextResponse.json({ error: "image_illisible", message: "L'image de départ n'a pas pu être relue. Réessayez." }, { status: 502 });
    type = r.headers.get("content-type") ?? type;
    octets = new Uint8Array(await r.arrayBuffer());
  }
  const dataUrl = `data:${type};base64,${Buffer.from(octets).toString("base64")}`;
  const r = await soumettrePlan(garde.value.ctx, qualite, duree, promptPlanVideo(plan, scene, s.voit, remarque || undefined), dataUrl);
  if (!r.ok) return NextResponse.json({ error: "video_echec", message: r.erreur }, { status: r.statut });
  return NextResponse.json({ job: r.job });
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await auteurPubliciste();
  if ("refus" in a) return a.refus;
  const { id } = await params;
  const u = new URL(req.url);
  const job = u.searchParams.get("job") ?? "";
  const scene = u.searchParams.get("scene") ?? "";
  if (!idValide(id) || !JOB_VIDEO.test(job) || !SCENE.test(scene)) return NextResponse.json({ error: "adresse_invalide" }, { status: 400 });
  const projet = await lireProjet(a.userId, id);
  if (!projet.ok) return refusPubliciste(projet.cause);
  // Interroger ne coûte rien : pas de quota, mais la clé de l'auteur (celle qui a payé le plan).
  const ctx = await contexteForUser(a.userId);
  const t = await suivrePlan(ctx, job);
  if (t.statut === "en_cours") return NextResponse.json({ statut: "en_cours" });
  if (t.statut === "echec") return NextResponse.json({ statut: "echec", message: t.erreur });
  const nom = nomFichierVideo(scene);
  const e = await enregistrerFichier(a.userId, id, nom, "video/mp4", t.octets, t.cout);
  if (!e.ok) return refusPubliciste(e.cause);
  return NextResponse.json({ statut: "fait", nom, cout: t.cout, octets: t.octets.length });
}
