// Construit index.html : les programmes de dessin et le son réunis dans une seule page (aucune image, aucun chargement extérieur).
// Dépendances : esbuild@0.20.2, dans le dossier indiqué par MODULES (par défaut ./node_modules).
const MODULES = process.env.MODULES || new URL("./node_modules", import.meta.url).pathname;
const { build } = await import(MODULES + "/esbuild/lib/main.js");
import { readFileSync, writeFileSync } from "node:fs";
const r = await build({ entryPoints: ["src/main.js"], bundle: true, minify: true, format: "iife", write: false, nodePaths: [MODULES], target: "es2020", loader: { ".glsl": "text" }, legalComments: "none" });
const js = r.outputFiles[0].text.replace(/<\/script/g, "<\\/script");
writeFileSync("index.html", readFileSync("modele.html", "utf8").replace("/*BUNDLE*/", () => js));
console.log("index.html", Math.round(js.length / 1024), "Ko de script");
