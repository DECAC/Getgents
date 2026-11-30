import { NextResponse } from "next/server";
import sharp from "sharp";
import { requireUserWithQuota } from "@/lib/server/gentGuard";
import { enregistrerFichier, lireProjet } from "@/lib/server/publicisteProjets";
import { genererPlanche } from "@/lib/server/publicisteDirection";
import { idValide, refusPubliciste } from "@/lib/server/routePubliciste";
import { FORMAT_IMAGE_FINALE, MODELE_IMAGE_FINALE, TAILLE_IMAGE_FINALE, nomFichierImage, promptImageFinale, validerPlan } from "@/lib/publicisteProduction";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Production : l'image finale d'UNE scène (Gemini 3 Pro Image, 2K, 9:16).
 * Le PNG rendu pèse ~7,6 Mo : converti ici en JPEG (qualité 86, ~0,6 Mo)
 * avant d'être rangé — onze images à 7,6 Mo, c'était ~85 Mo à télécharger
 * pour monter le film. Le plan vient de la page (il vient d'être fait et
 * n'est peut-être pas encore enregistré) ; la palette, du projet.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const garde = await requireUserWithQuota("image");
  if (!garde.ok) return garde.response;
  const { id } = await params;
  if (!idValide(id)) return NextResponse.json({ error: "id_invalide" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const scene = typeof body?.scene === "string" && /^s[a-z0-9]{1,12}$/.test(body.scene) ? body.scene : null;
  const plan = validerPlan(body?.plan);
  const remarque = typeof body?.remarque === "string" ? body.remarque.trim().slice(0, 400) : "";
  if (!scene || !plan?.scenes[scene]) return NextResponse.json({ error: "scene_invalide" }, { status: 400 });

  const owner = garde.value.user.id;
  const projet = await lireProjet(owner, id);
  if (!projet.ok) return refusPubliciste(projet.cause);
  if (!projet.etat.valide) return NextResponse.json({ error: "non_valide", message: "Validez d'abord la direction." }, { status: 409 });
  const pal = projet.etat.direction?.couleurs?.couleurs?.find((p) => p.id === projet.etat.choix.couleurs);
  const prompt = promptImageFinale(plan, scene, pal ? { nom: pal.nom, couleurs: pal.couleurs.map((c) => `${c.nom} ${c.hex}`) } : undefined, remarque || undefined);

  const r = await genererPlanche(garde.value.ctx, prompt, MODELE_IMAGE_FINALE, FORMAT_IMAGE_FINALE, TAILLE_IMAGE_FINALE);
  if (!r.ok) return NextResponse.json({ error: "image_echec", message: r.erreur }, { status: r.statut });
  let octets: Uint8Array = r.octets;
  let type = r.type;
  try {
    octets = new Uint8Array(await sharp(Buffer.from(r.octets)).jpeg({ quality: 86, mozjpeg: true }).toBuffer());
    type = "image/jpeg";
  } catch (e) {
    console.error(JSON.stringify({ tag: "getgents:publiciste", event: "jpeg_echec", detail: (e as Error).message.slice(0, 120) }));
  }
  const nom = nomFichierImage(scene);
  const e = await enregistrerFichier(owner, id, nom, type, octets, r.cout);
  if (!e.ok) return refusPubliciste(e.cause);
  return NextResponse.json({ nom, cout: r.cout, octets: octets.length });
}
