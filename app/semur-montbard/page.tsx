import type { Viewport } from "next";
import AppSemurMontbard from "@/components/covoit/AppSemurMontbard";
import { idConnecte } from "@/lib/server/covoit/service";
import { metadonnees } from "@/lib/server/covoit/metadonnees";

export const dynamic = "force-dynamic";

export const metadata = metadonnees();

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
