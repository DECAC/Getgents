import { NextResponse } from "next/server";
import { adresseDepuisTitre } from "@/lib/pagePublique";
import { donneesPersonnelles } from "@/lib/donneesPersonnelles";
import { requireUser } from "@/lib/server/session";
import { lirePage } from "@/lib/server/pages";
import { protectionActive } from "@/lib/server/accesPartage";
import { nomAuteur } from "@/lib/server/activitePages";
import { actualiserTexte, depublierPage, lirePublication, publierPage } from "@/lib/server/pagesPubliques";

/**
 * Page PUBLIQUE, côté AUTEUR : état (GET), publication (PUT {adresse,
 * editeur, relu}), dépublication IMMÉDIATE (DELETE), texte indexable
 * recalculé après une nouvelle version (POST).
 */
export const dynamic = "force-dynamic";
// Publier calcule le texte rendu (Chromium) : jusqu'à ~20 s.
export const maxDuration = 60;

const MIGRATION = "Les pages publiques ne sont pas encore installées (migration 048 à passer dans Supabase).";
const sansCache = { headers: { "Cache-Control": "no-store" } };

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const r = await lirePublication(auth.user.id, id).catch(() => null);
  if (!r) return NextResponse.json({ error: "La publication n'a pas pu être lue." }, { status: 500 });
  if (!r.ok)
    return r.raison === "introuvable"
      ? NextResponse.json({ error: "Page introuvable." }, { status: 404 })
      : NextResponse.json({ error: MIGRATION, migration: true }, { status: 503 });
  const page = await lirePage(auth.user.id, id);
  if (!page) return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
  const [protegee, nom] = await Promise.all([protectionActive(id).catch(() => true), nomAuteur(auth.user.id).catch(() => null)]);
  return NextResponse.json(
    {
      plateforme: r.plateforme,
      publication: r.publication,
      versionPage: page.version,
      protegee,
      proposition: { adresse: r.publication?.adresse ?? adresseDepuisTitre(page.titre), editeur: r.publication?.editeur ?? nom ?? "" },
      // Coordonnées ÉCRITES dans la page : montrées avant de la rendre publique.
      alertes: donneesPersonnelles(page.contenu),
    },
    sansCache
  );
}

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const corps = (await req.json().catch(() => ({}))) as { adresse?: unknown; editeur?: unknown; relu?: unknown };
  // La case « j'ai relu » est exigée ici aussi, pas seulement à l'écran.
  if (corps.relu !== true) return NextResponse.json({ error: "Confirmez avoir relu la page avant de la publier." }, { status: 400 });
  const r = await publierPage(auth.user.id, id, { adresse: corps.adresse, editeur: corps.editeur }).catch((e) => {
    console.error(JSON.stringify({ tag: "getgents:page-publique", event: "publication_echouee", detail: (e as Error).message }));
    return null;
  });
  if (!r) return NextResponse.json({ error: "La page n'a pas pu être publiée. Réessayez." }, { status: 500 });
  if (r.ok) return NextResponse.json({ publication: r.publication }, sansCache);
  const statut = { saisie: 400, introuvable: 404, plateforme_fermee: 403, protegee: 409, adresse_prise: 409, migration_manquante: 503 }[r.raison];
  return NextResponse.json({ error: r.raison === "migration_manquante" ? MIGRATION : r.message, migration: r.raison === "migration_manquante" }, { status: statut });
}

export async function DELETE(_req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const r = await depublierPage(auth.user.id, id).catch(() => "erreur" as const);
  if (r === "introuvable") return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
  if (r === "migration_manquante") return NextResponse.json({ error: MIGRATION, migration: true }, { status: 503 });
  if (r === "erreur") return NextResponse.json({ error: "La page n'a pas pu être dépubliée. Réessayez tout de suite." }, { status: 500 });
  return NextResponse.json({ ok: true }, sansCache);
}

export async function POST(_req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const p = await actualiserTexte(auth.user.id, id, true).catch(() => null);
  if (!p) return NextResponse.json({ error: "Le texte n'a pas pu être recalculé." }, { status: 500 });
  return NextResponse.json({ publication: p }, sansCache);
}
