#!/usr/bin/env node
/**
 * Outil de la veille hebdomadaire « IA et présidentielle 2027 ».
 * Voir scripts/veille-ia/CONSIGNE.md pour le déroulé complet.
 *
 *   node scripts/veille-ia/veille.mjs valider   <page.html>
 *   node scripts/veille-ia/veille.mjs verifier  <page.html> <propositions.json> [dossier-textes]
 *   node scripts/veille-ia/veille.mjs rapport   <page.html> <propositions.json> [verifications.json]
 *   node scripts/veille-ia/veille.mjs appliquer <page.html> <propositions.json> \
 *        --accepter p1,p2 [--accord p3] --date AAAA-MM-JJ --sortie <nouvelle-page.html>
 *
 * Node 22 exécute directement le module TypeScript (types effacés).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  appliquerPropositions,
  extraireDonnees,
  rapportMarkdown,
  remplacerDonnees,
  texteDuHtml,
  validerDonnees,
  verifierCitation,
} from "../../lib/veilleIa.ts";

const [commande, ...args] = process.argv.slice(2);
const lireJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const option = (nom) => {
  const i = args.indexOf(`--${nom}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const liste = (v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

function arreter(message) {
  console.error(message);
  process.exit(1);
}

/**
 * Texte d'une source : d'abord le fichier déposé par la boucle
 * (`<dossier>/<id>.txt` ou `.html`), sinon un téléchargement direct.
 * Jamais un résumé produit par un modèle : la vérification n'aurait alors
 * plus de sens.
 */
async function texteSource(source, dossier) {
  if (dossier) {
    for (const ext of ["txt", "html"]) {
      const f = join(dossier, `${source.id}.${ext}`);
      if (existsSync(f)) {
        const brut = readFileSync(f, "utf8");
        return ext === "html" ? texteDuHtml(brut) : brut;
      }
    }
  }
  try {
    const r = await fetch(source.url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) return null;
    return texteDuHtml(await r.text());
  } catch {
    return null;
  }
}

async function verifier(page, fichierPropositions, dossier) {
  const donnees = extraireDonnees(readFileSync(page, "utf8"));
  const p = lireJson(fichierPropositions);
  const sources = new Map(donnees.sources.map((s) => [s.id, s]));
  for (const o of p.operations) if (o.op === "ajouter_source") sources.set(o.source.id, o.source);

  const verdicts = {};
  const cache = new Map();
  for (const o of p.operations) {
    const cible =
      o.op === "ajouter_position" || o.op === "modifier_position"
        ? { texte: o.position.texte, source: o.position.source }
        : o.op === "ajouter_membre_fracture"
          ? { texte: o.membre.texte, source: o.membre.source }
          : null;
    if (!cible) continue;
    const source = sources.get(cible.source);
    if (!source) {
      verdicts[o.id] = `source inconnue (${cible.source})`;
      continue;
    }
    if (!cache.has(source.id)) cache.set(source.id, await texteSource(source, dossier));
    const texte = cache.get(source.id);
    if (texte === null) {
      verdicts[o.id] = "source non lue, à vérifier à la main";
      continue;
    }
    const v = verifierCitation(cible.texte, texte);
    verdicts[o.id] =
      v.statut === "verifiee"
        ? "citation retrouvée mot pour mot"
        : v.statut === "sans_guillemets"
          ? "résumé, à relire"
          : `INTROUVABLE dans la source : « ${v.manquants.join(" », « ")} »`;
  }
  console.log(JSON.stringify(verdicts, null, 2));
}

switch (commande) {
  case "valider": {
    const erreurs = validerDonnees(extraireDonnees(readFileSync(args[0], "utf8")));
    if (erreurs.length) arreter("Données incohérentes :\n- " + erreurs.join("\n- "));
    console.log("Données cohérentes.");
    break;
  }
  case "verifier":
    await verifier(args[0], args[1], args[2]);
    break;
  case "rapport": {
    const donnees = extraireDonnees(readFileSync(args[0], "utf8"));
    const verifs = args[2] ? lireJson(args[2]) : {};
    console.log(rapportMarkdown(lireJson(args[1]), donnees, verifs));
    break;
  }
  case "appliquer": {
    const date = option("date");
    const sortie = option("sortie");
    if (!date || !sortie) arreter("--date et --sortie sont obligatoires.");
    const html = readFileSync(args[0], "utf8");
    const r = appliquerPropositions(extraireDonnees(html), lireJson(args[1]), {
      acceptees: liste(option("accepter")),
      accordsSensibles: liste(option("accord")),
      date,
    });
    writeFileSync(sortie, remplacerDonnees(html, r.donnees));
    console.log(JSON.stringify({ appliquees: r.appliquees, refusees: r.refusees }, null, 2));
    break;
  }
  default:
    arreter("Commandes : valider | verifier | rapport | appliquer (voir l'en-tête du fichier).");
}
