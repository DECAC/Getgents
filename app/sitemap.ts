import type { MetadataRoute } from "next";
import { listerAnnuaire } from "@/lib/server/publicGent";
import { pagesPubliquesActives } from "@/lib/server/pagesPubliques";

/**
 * Plan du site : les gents publics et les pages publiques, et rien d'autre.
 *
 * `force-dynamic` parce que la liste change à chaque publication. Un plan mis
 * en cache annoncerait aux moteurs des gents dépubliés, et tairait les
 * nouveaux — l'inverse de ce qu'on attend de lui.
 */
export const dynamic = "force-dynamic";

function baseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://getgents.ai").replace(/\/+$/, "");
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = baseUrl();
  const [gents, pages] = await Promise.all([listerAnnuaire(1000).catch(() => []), pagesPubliquesActives().catch(() => [])]);

  return [
    { url: base, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/annuaire`, changeFrequency: "daily", priority: 0.8 },
    /* Les pages légales. Elles ne rapporteront jamais de visiteur, mais un
       service de catégorisation réseau qui découvre le domaine par son plan de
       site doit tomber sur l'identité de l'éditeur — c'est exactement ce qui
       distingue un domaine tenu par quelqu'un d'un domaine jetable. */
    ...["a-propos", "mentions-legales", "confidentialite", "contact", "cgu"].map((s) => ({
      url: `${base}/${s}`,
      changeFrequency: "yearly" as const,
      priority: 0.3,
    })),
    // Aide : ce que trouvent les moteurs et les IA qui cherchent « partager un artefact ».
    ...["aide", "aide/partager-un-artefact", "aide/connecteur"].map((s) => ({
      url: `${base}/${s}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...gents.map((g) => ({
      url: `${base}/${g.slug}`,
      lastModified: g.publieLe ? new Date(g.publieLe) : undefined,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    // Pages publiques (`/p/<adresse>`) : seulement les publiées, plateforme ouverte.
    ...pages.map((p) => ({
      url: `${base}/p/${p.adresse}`,
      lastModified: p.modifieeLe ? new Date(p.modifieeLe) : undefined,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}
