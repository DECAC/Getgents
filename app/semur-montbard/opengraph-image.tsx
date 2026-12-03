import { ImageResponse } from "next/og";
import { elementsHorizon } from "@/lib/covoit/dessinHorizon";
import { policesOg } from "@/lib/server/policesOg";

/**
 * Vignette d'aperçu du lien Semur-Montbard (WhatsApp, SMS, Facebook…) : le
 * paysage « L'horizon » de l'accueil et sa phrase. Sans elle, l'aperçu
 * reprenait l'icône « GG » de Getgents. Statique : rien de personnel.
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Semur ⇄ Montbard — ensemble jusqu'au TGV";
export const runtime = "nodejs";

export default async function Image() {
  const fonts = await policesOg();
  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: "flex", background: "#FFFFFF", fontFamily: "B", color: "#0F172A" }}>
        <div style={{ width: 600, display: "flex", flexDirection: "column", padding: "64px 0 0 64px" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 30, fontWeight: 700, letterSpacing: 3, color: "#166534" }}>
            SEMUR
            {/* « ⇄ » manque à la police des vignettes : dessiné. */}
            <svg width="40" height="30" viewBox="0 0 24 18" style={{ margin: "0 12px" }}>
              <path d="M3 5h17M15 1l5 4-5 4M21 13H4M9 9l-5 4 5 4" fill="none" stroke="#166534" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            MONTBARD
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 44, fontSize: 86, fontWeight: 700, lineHeight: 1.02, letterSpacing: -3 }}>
            <span>Ensemble</span>
            <span style={{ display: "flex" }}>
              jusqu&apos;au&nbsp;<span style={{ color: "#166534" }}>TGV</span>.
            </span>
          </div>
          <div style={{ display: "flex", marginTop: 30, fontSize: 30, paddingRight: 24, lineHeight: 1.35, color: "#334155", fontWeight: 400 }}>
            Le covoiturage de Semur-en-Auxois vers la gare de Montbard.
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", background: "#FFFFFF" }}>
          <svg width="600" height="354" viewBox="0 0 390 230">
            {elementsHorizon()}
          </svg>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "14px 36px 44px", background: "#F1F5F4", fontSize: 24, fontWeight: 700, color: "#475569" }}>
            <span>Semur-en-Auxois</span>
            <span>Montbard</span>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
