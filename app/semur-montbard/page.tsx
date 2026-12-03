import type { Metadata, Viewport } from "next";
import AppSemurMontbard from "@/components/covoit/AppSemurMontbard";
import { idConnecte } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Semur-Montbard — covoiturage vers le TGV",
  description: "Proposez ou trouvez une place entre Semur-en-Auxois et la gare TGV de Montbard.",
  // Service de voisinage, ouvert par lien : pas de référencement.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#111827" };

export default async function Page() {
  return <AppSemurMontbard connecte={!!(await idConnecte())} />;
}
