// Construit index.html : dessin, jeu, son et polices réunis dans une seule page (aucun chargement extérieur).
// Dépendances : three@0.160.0 et esbuild@0.20.2, dans le dossier indiqué par MODULES (par défaut ./node_modules).
const MODULES = process.env.MODULES || new URL("./node_modules", import.meta.url).pathname;
const { build } = await import(MODULES + "/esbuild/lib/main.js");
import { readFileSync, writeFileSync } from "node:fs";
const r = await build({ entryPoints: ["src/main.js"], bundle: true, minify: true, format: "iife", write: false, nodePaths: [MODULES], target: "es2020", legalComments: "none" });
const js = r.outputFiles[0].text.replace(/<\/script/g, "<\\/script");
// Musique : quatre morceaux enregistrés, dans musique/.
// Polices libres (OFL) : IM Fell English, Fraunces, Pinyon Script, réduites aux caractères utiles.
const police = (nom, f, style = "normal") => `@font-face{font-family:"${nom}";font-style:${style};src:url(data:font/woff2;base64,${readFileSync(`polices/${f}.woff2`).toString("base64")}) format("woff2");font-display:block}`;
const css = [police("IM Fell English", "fell"), police("IM Fell English", "felli", "italic"), police("Fraunces 2027", "fraunces"), police("Pinyon Script", "pinyon")].join("\n");
const musique = `window.__MUSIQUE={${["fil", "hiver", "descente", "carte"].map((n) => `${n}:"${readFileSync(`musique/${n}.mp3`).toString("base64")}"`).join(",")}};`;
writeFileSync("index.html", readFileSync("modele.html", "utf8").replace("/*POLICES*/", () => css).replace("/*BUNDLE*/", () => musique + js));
console.log("index.html", Math.round((js.length + css.length + musique.length) / 1024), "Ko");
