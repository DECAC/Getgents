import { dateLisible } from "@/lib/langueLecteur";
import { imagePublique, pagePubliqueParAdresse } from "@/lib/server/pagesPubliques";
import { vignettePublique } from "@/lib/server/vignettePublique";

/**
 * Image d'aperçu (og:image) d'une page PUBLIQUE. Lit l'image rangée pour la
 * version COURANTE (jamais une version précédente : une carte périmée serait
 * pire que pas de carte) ; sans elle, le titre seul. Dépubliée : 404.
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, props: { params: Promise<{ adresse: string }> }) {
  const { adresse } = await props.params;
  const pub = await pagePubliqueParAdresse(adresse).catch(() => null);
  if (!pub) return new Response("Cette page n'est pas publiée.", { status: 404, headers: { "Cache-Control": "no-store" } });
  const capture = await imagePublique(pub.page.id, pub.page.version).catch(() => null);
  const r = await vignettePublique({
    titre: pub.page.titre,
    editeur: pub.editeur,
    date: dateLisible(pub.page.updatedAt, "fr"),
    adresse: pub.adresse,
    capture,
  });
  r.headers.set("Cache-Control", capture ? "public, max-age=300" : "no-store");
  return r;
}
