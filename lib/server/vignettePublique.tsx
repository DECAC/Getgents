import { ImageResponse } from "next/og";
import { paletteDuTitre } from "@/lib/vignetteLien";
import { taillePng } from "@/lib/pagePublique";
import { policesOg } from "@/lib/server/policesOg";
import { TAILLE_VIGNETTE } from "@/lib/server/vignetteCapture";

/**
 * Image d'aperçu d'une page PUBLIQUE (WhatsApp, LinkedIn, moteurs) : le titre,
 * l'éditeur et la date à gauche, l'élément désigné par la page
 * (`data-getgents-apercu`) à droite. Sans élément : le haut de la page en
 * pleine largeur, avec un bandeau. Sans capture : le titre seul.
 */

const W = TAILLE_VIGNETTE.width;
const H = TAILLE_VIGNETTE.height;

export async function vignettePublique(o: {
  titre: string;
  editeur: string;
  date: string;
  adresse: string;
  capture: { png: Buffer; element: boolean } | null;
}): Promise<ImageResponse> {
  const p = paletteDuTitre(o.titre);
  const fonts = await policesOg();
  const src = o.capture ? `data:image/png;base64,${o.capture.png.toString("base64")}` : null;
  const t = o.capture ? taillePng(o.capture.png) : null;

  // Élément : il occupe la droite, à sa proportion, dans 720 × 590 au plus.
  let img: { w: number; h: number } | null = null;
  if (src && o.capture?.element && t) {
    const k = Math.min(720 / t.largeur, (H - 40) / t.hauteur);
    img = { w: Math.round(t.largeur * k), h: Math.round(t.hauteur * k) };
  }
  const titreTaille = o.titre.length > 70 ? 38 : o.titre.length > 45 ? 44 : 52;

  const texte = (largeur: number) => (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: largeur, height: "100%", padding: "48px 28px 40px 44px" }}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", width: 64, height: 8, background: p.accent, borderRadius: 4, marginBottom: 28 }} />
        <div style={{ display: "flex", fontSize: titreTaille, fontWeight: 700, lineHeight: 1.08, color: "#161616", letterSpacing: -1 }}>{o.titre}</div>
        <div style={{ display: "flex", fontSize: 22, color: "#5a5a5a", marginTop: 22 }}>{`Mise à jour le ${o.date}`}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 18, color: "#5a5a5a" }}>
        <div style={{ display: "flex" }}>{`Par ${o.editeur}`}</div>
        <div style={{ display: "flex", color: "#161616", fontWeight: 700, marginTop: 6 }}>{`getgents.ai/p/${o.adresse}`}</div>
      </div>
    </div>
  );

  let contenu;
  if (img && src) {
    contenu = (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff" }}>
        {texte(W - img.w - 40)}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: img.w + 40, height: "100%", borderLeft: "1px solid #e5e5e5" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={img.w} height={img.h} alt="" />
        </div>
      </div>
    );
  } else if (src) {
    contenu = (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff", position: "relative" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={W} height={H} style={{ position: "absolute", top: 0, left: 0 }} alt="" />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 72, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 36px", background: "#ffffff", borderTop: "1px solid #e5e5e5", fontSize: 22 }}>
          <div style={{ display: "flex", color: "#5a5a5a" }}>{`Par ${o.editeur} · mise à jour le ${o.date}`}</div>
          <div style={{ display: "flex", color: "#161616", fontWeight: 700 }}>{`getgents.ai/p/${o.adresse}`}</div>
        </div>
      </div>
    );
  } else {
    contenu = <div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff" }}>{texte(W)}</div>;
  }
  return new ImageResponse(<div style={{ display: "flex", width: "100%", height: "100%", fontFamily: "B" }}>{contenu}</div>, { width: W, height: H, fonts });
}
