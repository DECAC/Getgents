import type { Metadata } from "next";
import { baseUrl } from "@/lib/server/apercuLien";

export const TITRE_APP = "Semur ⇄ Montbard — ensemble jusqu'au TGV";
export const DESCRIPTION_APP = "Le covoiturage des voyageurs de Semur-en-Auxois vers la gare TGV de Montbard : proposez ou trouvez une place.";

/** Métadonnées communes aux pages de l'application ; `titre` et `description` nomment l'aperçu du lien. */
export function metadonnees(titre = TITRE_APP, description = DESCRIPTION_APP): Metadata {
  return {
    // Adresse absolue de la vignette (opengraph-image.tsx) : WhatsApp ne suit pas une adresse relative.
    metadataBase: new URL(baseUrl()),
    title: titre === TITRE_APP ? "Semur-Montbard — covoiturage vers le TGV" : titre,
    description,
    openGraph: { title: titre, description, type: "website", locale: "fr_FR", siteName: "Semur ⇄ Montbard" },
    // Le layout racine impose les icônes Getgents (« GG ») : on nomme celles de l'app (icon.tsx, apple-icon.tsx).
    icons: { icon: "/semur-montbard/icon", apple: "/semur-montbard/apple-icon" },
    twitter: { card: "summary_large_image", title: titre, description },
    // Service de voisinage, ouvert par lien : pas de référencement.
    robots: { index: false, follow: false },
  };
}
