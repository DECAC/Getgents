import type { Metadata, Viewport } from "next";
import AppSemurMontbard from "@/components/covoit/AppSemurMontbard";
import { idConnecte } from "@/lib/server/covoit/service";
import { baseUrl } from "@/lib/server/apercuLien";

export const dynamic = "force-dynamic";

const TITRE = "Semur ⇄ Montbard — ensemble jusqu'au TGV";
const DESCRIPTION = "Le covoiturage des voyageurs de Semur-en-Auxois vers la gare TGV de Montbard : proposez ou trouvez une place.";

export const metadata: Metadata = {
  // Adresse absolue de la vignette (opengraph-image.tsx) : WhatsApp ne suit pas une adresse relative.
  metadataBase: new URL(baseUrl()),
  title: "Semur-Montbard — covoiturage vers le TGV",
  description: DESCRIPTION,
  openGraph: { title: TITRE, description: DESCRIPTION, type: "website", locale: "fr_FR", siteName: "Semur ⇄ Montbard" },
  // Le layout racine impose les icônes Getgents (« GG ») : on nomme celles de l'app (icon.tsx, apple-icon.tsx).
  icons: { icon: "/semur-montbard/icon", apple: "/semur-montbard/apple-icon" },
  twitter: { card: "summary_large_image", title: TITRE, description: DESCRIPTION },
  // Service de voisinage, ouvert par lien : pas de référencement.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function Page() {
  return (
    <>
      {/* Police de la charte B ; autorisée par la CSP (fonts.googleapis.com / gstatic). React 19 la place dans <head>. */}
      <link rel="stylesheet" precedence="default" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" />
      <AppSemurMontbard connecte={!!(await idConnecte())} />
    </>
  );
}
