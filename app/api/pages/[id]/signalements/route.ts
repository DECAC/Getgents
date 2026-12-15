import { NextResponse } from "next/server";
import { estStatut } from "@/lib/signalements";
import { requireUser } from "@/lib/server/session";
import {
  classerSignalement,
  definirReglageSignalements,
  lireReglageSignalements,
  marquerSignalementsVus,
  signalementsDeLaPage,
} from "@/lib/server/signalementsPages";

/**
 * Signalements d'une page, côté AUTEUR : réglage (GET/PUT), liste (GET),
 * classement (PATCH). `?vus=1` marque les nouveaux comme vus.
 */
export const dynamic = "force-dynamic";

const MIGRATION = "Les signalements ne sont pas encore installés (migration 047 à passer dans Supabase).";

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const reglage = await lireReglageSignalements(auth.user.id, id).catch(() => null);
  if (!reglage) return NextResponse.json({ error: "Les signalements n'ont pas pu être lus." }, { status: 500 });
  if (!reglage.ok)
    return reglage.raison === "introuvable"
      ? NextResponse.json({ error: "Page introuvable." }, { status: 404 })
      : NextResponse.json({ error: MIGRATION, migration: true }, { status: 503 });
  const liste = await signalementsDeLaPage(auth.user.id, id).catch(() => null);
  if (!liste?.ok) return NextResponse.json({ error: "Les signalements n'ont pas pu être lus." }, { status: 500 });
  if (new URL(req.url).searchParams.get("vus") === "1") await marquerSignalementsVus(auth.user.id, id).catch(() => undefined);
  return NextResponse.json({ actif: reglage.valeur, signalements: liste.valeur }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const corps = (await req.json().catch(() => ({}))) as { actif?: unknown };
  if (typeof corps.actif !== "boolean") return NextResponse.json({ error: "Réglage invalide." }, { status: 400 });
  const r = await definirReglageSignalements(auth.user.id, id, corps.actif).catch(() => "erreur" as const);
  if (r === "introuvable") return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
  if (r === "migration_manquante") return NextResponse.json({ error: MIGRATION, migration: true }, { status: 503 });
  if (r === "erreur") return NextResponse.json({ error: "Le réglage n'a pas pu être enregistré. Réessayez." }, { status: 500 });
  console.log(JSON.stringify({ tag: "getgents:signalement", event: corps.actif ? "active" : "coupe" }));
  return NextResponse.json({ actif: corps.actif });
}

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const corps = (await req.json().catch(() => ({}))) as { signalement?: unknown; statut?: unknown };
  if (typeof corps.signalement !== "string" || !estStatut(corps.statut)) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  const ok = await classerSignalement(auth.user.id, id, corps.signalement, corps.statut).catch(() => null);
  if (ok === null) return NextResponse.json({ error: "Le classement n'a pas pu être enregistré. Réessayez." }, { status: 500 });
  if (!ok) return NextResponse.json({ error: "Signalement introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true, statut: corps.statut });
}
