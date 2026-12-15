import { createHmac } from "crypto";
import { signerAdresse, type ObjetContenu } from "@/lib/adresseSignee";
import { CHEMIN_CONTENU, lireDomaineContenu, origineAppValide, type DomaineContenu } from "@/lib/domaineContenu";

/** Le domaine de contenu configuré (`DOMAINE_CONTENU`), ou null : tout reste sur getgents.ai. */
export function domaineContenu(): DomaineContenu | null {
  return lireDomaineContenu(process.env.DOMAINE_CONTENU);
}

/** Clé des adresses signées, dérivée de SECRET_BOX_KEY (déjà requise en production). */
export function cleContenu(): string {
  const base = process.env.SECRET_BOX_KEY;
  if (base) return createHmac("sha256", base).update("getgents:domaine-contenu").digest("hex");
  return process.env.NODE_ENV === "production" ? "" : "cle-contenu-developpement";
}

/** Origine de l'application qui signe : celle de la requête reçue (getgents.ai, ou localhost en développement). */
export function origineApp(req: Request): string | null {
  const o = new URL(req.url).origin;
  return origineAppValide(o) ? o : null;
}

/**
 * L'aperçu d'une page pour son PROPRIÉTAIRE (fiche, vignettes de « Mes pages »)
 * se garde 5 minutes dans SON navigateur : l'adresse porte la version (`?v=`),
 * une nouvelle version change d'adresse. Rouvrir « Mes pages » ne relance plus
 * chaque vignette. Un lien de destinataire n'est JAMAIS gardé : une révocation
 * doit valoir tout de suite.
 */
export const cacheDocument = (t: string) => (t === "page" ? "private, max-age=300" : "private, no-store");

/**
 * Redirige le cadre vers le domaine de contenu, ou null s'il n'est pas
 * configuré (la route sert alors le document elle-même, comme avant).
 * 307 pour un brouillon : le navigateur y reposte le même corps.
 */
export function versDomaineContenu(req: Request, objet: ObjetContenu, statut: 302 | 307 = 302, suffixe = ""): Response | null {
  const d = domaineContenu();
  if (!d) return null;
  const cle = cleContenu();
  const o = origineApp(req);
  if (!cle || !o) {
    console.error(JSON.stringify({ tag: "getgents:contenu", event: "signature_impossible", cle: !!cle, origine: !!o }));
    return new Response("Document momentanément indisponible.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const jeton = signerAdresse(objet, { cle, origineApp: o, maintenant: Date.now() });
  return new Response(null, {
    status: statut,
    headers: {
      Location: `${d.origine}${CHEMIN_CONTENU}${jeton}${suffixe}`,
      "Cache-Control": cacheDocument(objet.t),
      "Referrer-Policy": "no-referrer",
    },
  });
}

/**
 * Le navigateur a REPLIÉ un document sur getgents.ai : le domaine de contenu
 * n'a pas répondu chez lui (filtre d'entreprise, DNS). Journalisé — sans ce
 * journal, un domaine injoignable pour TOUT LE MONDE passerait inaperçu,
 * puisque le repli le masque. Beaucoup de `repli_direct` d'un coup : vérifier
 * le domaine (DNS, Vercel) avant tout.
 */
export function journalRepli(objet: "partage" | "page" | "brouillon" | "public"): void {
  console.info(JSON.stringify({ tag: "getgents:contenu", event: "repli_direct", objet }));
}

/** `?direct=1` sur la requête : sert le document ici, et le journalise. */
export function repliDirect(req: Request, objet: "partage" | "page" | "public"): boolean {
  const direct = new URL(req.url).searchParams.get("direct") === "1";
  if (direct) journalRepli(objet);
  return direct;
}
