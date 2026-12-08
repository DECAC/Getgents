import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/session";
import { estIdPage } from "@/lib/server/pages";
import { enregistrerInstructions, lireInstructions } from "@/lib/server/instructionsPages";
import { validerInstructions } from "@/lib/instructionsPage";

/** Instructions de l'assistant d'une page : un texte, lu avec la page, invisible pour le lecteur. */
export const dynamic = "force-dynamic";

const MIGRATION = "Les instructions ne sont pas encore en place (migration 046 à passer dans Supabase).";

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  if (!estIdPage(params.id)) return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
  const r = await lireInstructions(auth.user.id, params.id).catch(() => null);
  if (!r) return NextResponse.json({ error: "Les instructions n'ont pas pu être lues. Réessayez." }, { status: 503 });
  if (r.ok) return NextResponse.json({ instructions: r.valeur }, { headers: { "Cache-Control": "no-store" } });
  if (r.raison === "migration_manquante") return NextResponse.json({ error: MIGRATION, migration: true }, { status: 503 });
  return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
}

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  if (!estIdPage(params.id)) return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
  const v = validerInstructions(await req.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ error: v.erreur }, { status: 400 });
  const r = await enregistrerInstructions(auth.user.id, params.id, { texte: v.texte, source: v.source }).catch((e) => {
    console.error(JSON.stringify({ tag: "getgents:pages", event: "instructions_non_enregistrees", detail: (e as Error).message }));
    return null;
  });
  if (!r) return NextResponse.json({ error: "Les instructions n'ont pas pu être enregistrées. Réessayez." }, { status: 503 });
  if (r.ok) {
    // Ni le texte ni le nom du fichier au journal : ils peuvent porter des données personnelles.
    console.log(JSON.stringify({ tag: "getgents:pages", event: v.texte ? "instructions_enregistrees" : "instructions_retirees", caracteres: v.texte.length, importees: !!v.source }));
    return NextResponse.json({ instructions: r.valeur });
  }
  if (r.raison === "migration_manquante") return NextResponse.json({ error: MIGRATION, migration: true }, { status: 503 });
  return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
}
