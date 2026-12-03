import { ImageResponse } from "next/og";

/** Icône de l'écran d'accueil (iPhone) : la silhouette de Semur (tours de l'Orle d'Or, flèche de la collégiale) et la route vers Montbard — pas le « GG » de Getgents. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: 180, height: 180, display: "flex", background: "#166534" }}>
        <svg width="180" height="180" viewBox="0 0 100 100">
          <path d="M0 100 L0 74 Q30 64 60 70 Q80 74 100 70 L100 100 Z" fill="#14532D" />
          <g fill="#FFFFFF">
            <rect x="16" y="44" width="13" height="30" />
            <path d="M14 44 L22.5 32 L31 44 Z" />
            <rect x="34" y="52" width="11" height="22" />
            <path d="M32 52 L39.5 43 L47 52 Z" />
            <rect x="57" y="40" width="8" height="34" />
            <path d="M55 40 L61 14 L67 40 Z" />
          </g>
          <path d="M66 84 Q78 80 92 72" stroke="#FBBF24" strokeWidth="4" strokeDasharray="6 5" strokeLinecap="round" fill="none" />
        </svg>
      </div>
    ),
    size,
  );
}
