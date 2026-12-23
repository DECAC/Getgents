/* Les matières : métaux d'horlogerie, laque, bois, tissu. Tout est calculé, aucune image. */
import * as THREE from "three";
export const BRUIT3 = `
float hh(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vb(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vb(p); p=p*2.03+7.1; a*=.5; } return s; }`;
/* Usure : la brillance varie comme sur un vrai métal (traces de doigts, polissage, creux plus sombres). « brosse » : reflets coniques des pièces tournées. */
export function user(mat, { ech = 0.35, force = 0.22, brosse = 0, teinte = 0.18, axe = "z", rayures = 0.5 } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOb; varying vec3 vTg;").replace("#include <begin_vertex>", `#include <begin_vertex>\nvOb=position; vTg=normalMatrix*${axe === "z" ? "vec3(-position.y,position.x,0.)" : "vec3(position.z,0.,-position.x)"};`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vOb; varying vec3 vTg;" + BRUIT3)
      .replace("#include <color_fragment>", `#include <color_fragment>\nfloat us=fb(vOb*${ech.toFixed(3)}+3.); float fin=vb(vOb*${(ech * 9).toFixed(3)}); diffuseColor.rgb*=mix(1.,.55+.9*us,${teinte.toFixed(3)});`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nfloat ro_=${axe === "z" ? "length(vOb.xy)" : "length(vOb.xz)"}; float ra=vb(vec3(ro_*26.,atan(vOb.y,vOb.x)*1.5,vOb.z*.2)); roughnessFactor=clamp(roughnessFactor*(1.+${force.toFixed(3)}*(us*2.6-1.2)+${(force * 0.6).toFixed(3)}*(fin-.5))+${(0.10 * rayures).toFixed(3)}*(ra-.5)*step(.001,${brosse.toFixed(3)}),.04,1.);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${brosse ? `{ vec3 tg=normalize(vTg-normal*dot(vTg,normal)); vec3 bt=cross(normal,tg); float w=smoothstep(.75,.98,abs(dot(normal,normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)))))); normal=normalize(normal+bt*(ra-.5)*${(0.16 * brosse).toFixed(3)}*w); }` : ""}`);
    if (mat.anisotropy > 0) sh.fragmentShader = sh.fragmentShader.replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n{ vec3 tg=normalize(vTg-normal*dot(vTg,normal)); material.anisotropyT=tg; material.anisotropyB=normalize(cross(normal,tg)); material.alphaT=mix(pow2(material.roughness),1.,pow2(material.anisotropy)); }");
  };
  mat.customProgramCacheKey = () => ["usure", ech, force, brosse, teinte, axe, rayures, mat.anisotropy || 0].join("|"); return mat;
}
const M = (o) => new THREE.MeshStandardMaterial(o), PH = (o) => new THREE.MeshPhysicalMaterial(o);
export const MAT = {
  laiton: user(PH({ color: "#e0a94c", metalness: 1, roughness: 0.27, anisotropy: 0.55 }), { brosse: 0.6 }),
  laitonPoli: user(M({ color: "#f0bd62", metalness: 1, roughness: 0.13 }), { force: 0.35, teinte: 0.1 }),
  laitonSombre: user(PH({ color: "#a8702c", metalness: 1, roughness: 0.36, anisotropy: 0.5 }), { brosse: 0.7, teinte: 0.4 }),
  cuivre: user(PH({ color: "#d9774a", metalness: 1, roughness: 0.25, anisotropy: 0.5 }), { brosse: 0.6 }),
  argent: user(PH({ color: "#ced6e2", metalness: 1, roughness: 0.22, anisotropy: 0.6 }), { brosse: 0.6, teinte: 0.1 }),
  acier: user(M({ color: "#8d98a8", metalness: 1, roughness: 0.3 }), { force: 0.5, teinte: 0.35, ech: 0.8 }),
  bleui: user(M({ color: "#2350c4", metalness: 1, roughness: 0.16 }), { force: 0.3, teinte: 0.3 }),
  rubis: PH({ color: "#c4082e", metalness: 0, roughness: 0.05, clearcoat: 1, emissive: "#7a0018", emissiveIntensity: 0.7 }),
  laque: PH({ color: "#0a1c4a", metalness: 0.0, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }),
  email: PH({ color: "#122c74", metalness: 0.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
  or: M({ color: "#ffcf73", metalness: 1, roughness: 0.2, emissive: "#ff9d2e", emissiveIntensity: 0.12 }),
  ampoule: new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc26a").multiplyScalar(5) }),
  cuir: M({ color: "#5a2d1a", roughness: 0.62 }), verre: PH({ color: "#dcebff", metalness: 0, roughness: 0.02, transparent: true, opacity: 0.16, clearcoat: 1, envMapIntensity: 2.6, side: THREE.DoubleSide, depthWrite: false }),
};
// Le bois : cernes et fibres suivent la pièce.
MAT.bois = PH({ color: "#7a4322", roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.25 });
MAT.bois.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOb;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOb=position;"); sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vOb;" + BRUIT3).replace("#include <color_fragment>", "#include <color_fragment>\nvec3 bq=vOb*vec3(1.,.09,1.); float ce=fb(bq*1.1+2.); float an=.5+.5*sin((length(vOb.xz+vec2(.6,.2))+ce*1.6)*15.); float fi=vb(vOb*vec3(34.,1.4,34.)); diffuseColor.rgb*=mix(.48,1.25,an*.6+fi*.4); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.25,.9,.6),ce);"); };
/* Tissu : trame fine et reflet rasant. */
export function tissu(coul, { sheen = 1, reflet = "#ffb9a0", double = false, trame = 60 } = {}) {
  const m = PH({ color: coul, roughness: 0.78, sheen, sheenRoughness: 0.42, sheenColor: reflet, vertexColors: false, side: double ? THREE.DoubleSide : THREE.FrontSide, emissive: coul, emissiveIntensity: double ? 0.10 : 0.0 });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOb;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOb=position;"); sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vOb;" + BRUIT3).replace("#include <color_fragment>", `#include <color_fragment>\nfloat tr=.5+.25*sin(vOb.x*${trame.toFixed(1)}+vOb.z*${(trame * 0.6).toFixed(1)})+.25*sin(vOb.y*${trame.toFixed(1)}); diffuseColor.rgb*=.90+.12*tr+.22*(fb(vOb*3.)-.5);`); };
  m.customProgramCacheKey = () => "tissu" + trame; return m;
}
/* Le décor reflété par les métaux : une nuit bleue, une grande lumière chaude, un liseré froid et des éclats. */
export function reflets(renderer) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  s.add(new THREE.Mesh(new THREE.SphereGeometry(60, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: "varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec3 v;" + BRUIT3 + "void main(){ float h=v.y*.5+.5; vec3 c=mix(vec3(.050,.028,.020),vec3(.020,.042,.115),smoothstep(.2,.7,h)); c+=vec3(.10,.16,.34)*pow(fb(v*2.4+4.),2.5)*2.; c+=vec3(.30,.16,.06)*exp(-pow((v.y+.12)*5.,2.))*.7; gl_FragColor=vec4(c,1.); }" })));
  const pan = (w, h, c, i, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  pan(26, 15, "#ffe2b8", 9, -26, 30, 14); pan(6, 34, "#fff0d8", 6, -40, 8, -12); pan(12, 26, "#6f9dff", 4.2, 40, 8, -16); pan(40, 3, "#ffd09a", 5, 6, 26, -38); pan(3, 20, "#ffffff", 9, 22, 20, 34); pan(30, 5, "#ff9a4a", 1.6, 0, -32, 10); pan(2.5, 2.5, "#ffffff", 40, -10, 38, -20); pan(2, 2, "#cfe0ff", 40, 34, 26, 12);
  const t = pm.fromScene(s, 0.012, 0.1, 200).texture; pm.dispose(); return t;
}
