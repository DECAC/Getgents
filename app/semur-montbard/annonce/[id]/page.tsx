import type { Metadata, Viewport } from "next";
import AppSemurMontbard from "@/components/covoit/AppSemurMontbard";
import { donneesPartage, idConnecte } from "@/lib/server/covoit/service";
import { metadonnees } from "@/lib/server/covoit/metadonnees";
import { sousTitrePartage, titrePartage } from "@/lib/covoit/partage";

/**
 * Lien partagé d'une PLACE proposée (WhatsApp…) : l'aperçu dit « 3 places pour
 * le mercredi 9 décembre, train de 07:05 », la page ouvre l'application sur
 * l'annonce. Une annonce retirée ou passée ouvre simplement les trajets.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await donneesPartage((await params).id);
  return d ? metadonnees(titrePartage(d), sousTitrePartage(d)) : metadonnees();
}

export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function Page({ params }: Props) {
  const { id } = await params;
  return (
    <>
      <link rel="stylesheet" precedence="default" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" />
      <AppSemurMontbard connecte={!!(await idConnecte())} annonceInitiale={id} />
    </>
  );
}
