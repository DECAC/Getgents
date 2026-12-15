import { marked } from "marked";
import { CSP_ARTEFACT, documentArtefact } from "@/lib/documentArtefact";
import { repliDirect, versDomaineContenu } from "@/lib/server/domaineContenu";
import { contenuAvecFichiers } from "@/lib/server/fichiersPages";
import { pagePubliqueParAdresse } from "@/lib/server/pagesPubliques";

/**
 * Le document d'une page PUBLIQUE, chargé dans le cadre de `/p/<adresse>`.
 * Même isolement qu'un lien privé (CSP `sandbox`, domaine de contenu quand il
 * est configuré). Relu à chaque requête, jamais gardé en cache : une
 * dépublication vaut tout de suite.
 */
export const dynamic = "force-dynamic";

const texte = (s: string, status: number) =>
  new Response(s, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });

export async function GET(req: Request, props: { params: Promise<{ adresse: string }> }) {
  const { adresse } = await props.params;
  const pub = await pagePubliqueParAdresse(adresse).catch(() => null);
  if (!pub) return texte("Cette page n'est pas publiée.", 404);
  const ailleurs = repliDirect(req, "public") ? null : versDomaineContenu(req, { t: "public", s: pub.adresse });
  if (ailleurs) return ailleurs;
  const html = documentArtefact(await contenuAvecFichiers(pub.page.id, pub.page.contenu), pub.page.format, pub.page.titre, (md) => marked.parse(md, { async: false }) as string);
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP_ARTEFACT,
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      // Le texte indexable est dans /p/<adresse> ; le document lui-même ne doit pas apparaître seul.
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
