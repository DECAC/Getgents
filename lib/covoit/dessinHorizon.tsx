/**
 * Semur-Montbard — le paysage « L'horizon » (maquette L1, 03/12), partagé par
 * l'accueil de l'application et la vignette d'aperçu du lien. Semur (tours de
 * l'Orle d'Or, collégiale, pont Joly, Armançon) → route → Montbard (tour de
 * l'Aubespin, parc Buffon) et le TGV. SVG simple : `next/og` le dessine aussi,
 * à condition de l'APPELER comme une fonction (`{elementsHorizon()}`) — il
 * n'accepte que des éléments SVG natifs dans un <svg>, pas un composant.
 */
export function elementsHorizon() {
  return (
    <g>
      <path d="M0 230 L0 150 Q40 132 70 128 L118 128 Q150 132 170 150 Q210 178 260 176 Q320 172 390 160 L390 230 Z" fill="#DCE7E2" />
      <g fill="#166534">
        <rect x="30" y="86" width="20" height="44" />
        <path d="M28 86 L40 70 L52 86 Z" />
        <rect x="58" y="96" width="16" height="34" />
        <path d="M56 96 L66 84 L76 96 Z" />
        <rect x="82" y="92" width="18" height="38" />
        <path d="M80 92 L91 78 L102 92 Z" />
        <rect x="114" y="74" width="10" height="56" />
        <path d="M112 74 L119 40 L126 74 Z" />
      </g>
      <path d="M120 178 L230 178" stroke="#166534" strokeWidth="5" />
      <path d="M132 178 Q147 160 162 178 M166 178 Q181 160 196 178 M200 178 Q215 160 230 178" fill="none" stroke="#166534" strokeWidth="3" />
      <path d="M110 196 Q190 186 250 196" stroke="#93C5FD" strokeWidth="3" fill="none" />
      <path d="M232 174 Q290 150 330 128" stroke="#D97706" strokeWidth="3" strokeDasharray="7 7" fill="none" />
      <g fill="#14532D">
        <rect x="334" y="78" width="20" height="54" />
        <rect x="332" y="74" width="24" height="6" />
        <circle cx="370" cy="118" r="14" />
        <circle cx="318" cy="124" r="10" />
      </g>
      <path d="M250 214 L382 214 Q390 214 386 206 L372 200 L250 200 Z" fill="#0F172A" />
      <rect x="258" y="203" width="90" height="4" fill="#fff" />
    </g>
  );
}
