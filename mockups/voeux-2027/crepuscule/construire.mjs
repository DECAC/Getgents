// Construit index.html : une seule page, aucun chargement extérieur. Dépendances : three@0.160.0, esbuild@0.20.2 (dossier MODULES).
const MODULES = process.env.MODULES || new URL("./node_modules", import.meta.url).pathname;
const { build } = await import(MODULES + "/esbuild/lib/main.js");
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const r = await build({ entryPoints: ["src/main.js"], bundle: true, minify: true, format: "iife", write: false, nodePaths: [MODULES], target: "es2021", legalComments: "none", loader: { ".bin": "binary" } });
const js = r.outputFiles[0].text.replace(/<\/script/g, "<\\/script");
const son = existsSync("vent.mp3") ? `window.__SON="${readFileSync("vent.mp3").toString("base64")}";` : "";
writeFileSync(process.env.SORTIE || "index.html", readFileSync("modele.html", "utf8").replace("/*BUNDLE*/", () => son + js)); console.log(Math.round((js.length + son.length) / 1024), "Ko");
