import { ImageResponse } from "next/og";
import { elementsHorizon } from "@/lib/covoit/dessinHorizon";
import { dateLisible } from "@/lib/covoit/horaires";
import { policesOg } from "@/lib/server/policesOg";
import { donneesPartage } from "@/lib/server/covoit/service";
import VignetteApp from "../../opengraph-image";

/**
 * Vignette d'une PLACE partagée : nombre de places, date, train. Rien que ce
 * qu'un visiteur sans compte voit déjà (prénom, commune) — tout le groupe la
 * voit, et WhatsApp la garde. Annonce introuvable : la vignette de l'app.
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Une place en covoiturage vers la gare TGV de Montbard";
export const runtime = "nodejs";

const VERT = "#166534";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const d = await donneesPartage((await params).id);
  if (!d) return VignetteApp();
  const fonts = await policesOg();
  const aller = d.train.sens === "aller";
  const places = d.restantes > 0 ? `${d.restantes} place${d.restantes > 1 ? "s" : ""}` : "Complet";
  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: "flex", background: "#FFFFFF", fontFamily: "B", color: "#0F172A" }}>
        <div style={{ width: 720, display: "flex", flexDirection: "column", padding: "56px 0 0 64px" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 26, fontWeight: 700, letterSpacing: 3, color: VERT }}>
            SEMUR
            {/* « ⇄ » manque à la police des vignettes : dessiné. */}
            <svg width="34" height="26" viewBox="0 0 24 18" style={{ margin: "0 10px" }}>
              <path d="M3 5h17M15 1l5 4-5 4M21 13H4M9 9l-5 4 5 4" fill="none" stroke={VERT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            MONTBARD
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 112, fontWeight: 700, lineHeight: 1, letterSpacing: -4, color: d.restantes > 0 ? VERT : "#64748B" }}>
            {places}
          </div>
          <div style={{ display: "flex", marginTop: 14, fontSize: 44, fontWeight: 700, letterSpacing: -1, whiteSpace: "nowrap" }}>pour le {dateLisible(d.jour)}</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 34 }}>
            <div style={{ display: "flex", flexShrink: 0, whiteSpace: "nowrap", padding: "10px 22px", borderRadius: 14, background: "#ECFDF3", border: `2px solid ${VERT}`, fontSize: 32, fontWeight: 700, color: VERT }}>
              Train de {d.periode.depart}
            </div>
            <div style={{ display: "flex", marginLeft: 18, fontSize: 28, color: "#334155", whiteSpace: "nowrap" }}>
              {aller ? "Montbard → Paris" : "Paris → Montbard"}
            </div>
          </div>
          <div style={{ display: "flex", marginTop: 26, fontSize: 28, color: "#475569", whiteSpace: "nowrap" }}>
            {[d.prenom ? `Proposé par ${d.prenom}` : "Covoiturage", aller ? (d.lieu ? `départ de ${d.lieu.replace(/-en-Auxois$/, "")}` : "vers la gare") : "depuis la gare"].join(" · ")}
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
          <svg width="480" height="283" viewBox="0 0 390 230">
            {elementsHorizon()}
          </svg>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "14px 32px 44px", background: "#F1F5F4", fontSize: 22, fontWeight: 700, color: "#475569" }}>
            <span>Semur-en-Auxois</span>
            <span>Montbard</span>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
