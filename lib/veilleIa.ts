/**
 * Veille hebdomadaire « L'IA chez les candidats à la présidentielle 2027 ».
 *
 * La page vit dans un fichier HTML autonome dont TOUTES les données tiennent
 * dans un bloc `<script type="application/json" id="donnees">`. La boucle du
 * lundi ne réécrit jamais la page : elle PROPOSE des opérations sur ce bloc,
 * l'éditeur les accepte une à une, et seules les acceptées sont appliquées.
 *
 * Deux garde-fous ne dépendent pas du modèle :
 * - une opération SENSIBLE (carte des placements, lignes de fracture, liste
 *   des candidats) exige un accord explicite EN PLUS de son acceptation ;
 * - le résultat est revalidé en entier (sources citées existantes, thèmes
 *   connus…) : une page incohérente n'est jamais produite.
 *
 * Module PUR — testable. Aussi exécuté tel quel par Node (types effacés) depuis
 * `scripts/veille-ia/veille.mjs` : syntaxe effaçable seulement, aucun import.
 */

export type NatureSource = "primaire" | "presse" | "agregateur";

export type Source = {
  id: string;
  media: string;
  titre: string;
  date: string;
  url: string;
  nature: NatureSource;
  dateIncertaine?: boolean;
};

export type Position = {
  theme: string;
  type: "citation" | "resume";
  texte: string;
  source: string;
  verifier?: boolean | string;
};

export type Candidat = {
  id: string;
  nom: string;
  parti: string;
  note?: string;
  positions: Position[];
};

export type Membre = { cand: string; texte: string; source: string };
export type Camp = { libelle: string; membres: Membre[] };
export type Fracture = { question: string; pour: Camp; contre: Camp };

export type Placement = {
  cand: string;
  x: number | null;
  y: number | null;
  jx?: string;
  jy?: string;
  sx?: string[];
  sy?: string[];
};

export type Donnees = {
  etat: string;
  themes: { id: string; libelle: string }[];
  sources: Source[];
  candidats: Candidat[];
  analyse: {
    fractures: Fracture[];
    axes: unknown;
    placements: Placement[];
  };
  divergences: { titre: string; points: string[] }[];
  nonCouverts: { nom: string; texte: string }[];
};

/** Opérations ordinaires : acceptées d'un « oui ». */
export type OperationOrdinaire =
  | { op: "ajouter_source"; source: Source }
  | { op: "ajouter_position"; candidat: string; position: Position }
  | { op: "modifier_position"; candidat: string; ancienTexte: string; position: Position }
  | { op: "retirer_position"; candidat: string; ancienTexte: string }
  | { op: "ajouter_divergence"; divergence: { titre: string; points: string[] } }
  | { op: "modifier_divergence"; titre: string; divergence: { titre: string; points: string[] } }
  | { op: "modifier_non_couvert"; nom: string; texte: string | null };

/** Opérations SENSIBLES : exigent un accord explicite en plus. */
export type OperationSensible =
  | { op: "modifier_placement"; placement: Placement }
  | { op: "ajouter_membre_fracture"; question: string; camp: "pour" | "contre"; membre: Membre }
  | { op: "retirer_membre_fracture"; question: string; camp: "pour" | "contre"; cand: string }
  | { op: "ajouter_candidat"; candidat: Candidat }
  | { op: "retirer_candidat"; candidat: string };

export type Operation = (OperationOrdinaire | OperationSensible) & {
  id: string;
  /** Pourquoi la boucle propose ce changement (une phrase). */
  motif?: string;
};

export type Propositions = {
  /** Lundi de la veille, AAAA-MM-JJ. */
  semaine: string;
  /** Fenêtre couverte et requêtes lancées, identiques pour chaque candidat. */
  fenetre?: { du: string; au: string };
  requetes?: string[];
  operations: Operation[];
  /** Trouvailles écartées (citation introuvable, source non datée…). */
  ecartees?: { candidat: string; texte: string; url?: string; raison: string }[];
};

export const OPERATIONS_SENSIBLES = new Set([
  "modifier_placement",
  "ajouter_membre_fracture",
  "retirer_membre_fracture",
  "ajouter_candidat",
  "retirer_candidat",
]);

export function estSensible(op: { op: string }): boolean {
  return OPERATIONS_SENSIBLES.has(op.op);
}

// ─── Lecture et écriture du bloc de données ─────────────────────────────────

const MOTIF_BLOC = /(<script\s+type="application\/json"\s+id="donnees"\s*>)([\s\S]*?)(<\/script>)/;

export function extraireDonnees(html: string): Donnees {
  const m = html.match(MOTIF_BLOC);
  if (!m) throw new Error('Bloc <script type="application/json" id="donnees"> introuvable.');
  return JSON.parse(m[2]) as Donnees;
}

/**
 * Réécrit le bloc. `<` est échappé : un texte cité qui contiendrait
 * « </script> » fermerait sinon le bloc et casserait la page.
 */
export function remplacerDonnees(html: string, donnees: Donnees): string {
  if (!MOTIF_BLOC.test(html)) throw new Error("Bloc de données introuvable.");
  const json = JSON.stringify(donnees, null, 1).replace(/</g, "\\u003c");
  return html.replace(MOTIF_BLOC, (_t, ouvre: string, _a: string, ferme: string) => ouvre + json + ferme);
}

// ─── Validation complète ────────────────────────────────────────────────────

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const NATURES = new Set(["primaire", "presse", "agregateur"]);

export function validerDonnees(d: Donnees): string[] {
  const erreurs: string[] = [];
  if (!DATE_ISO.test(d.etat ?? "")) erreurs.push(`etat : date invalide (${d.etat}).`);

  const themes = new Set(d.themes.map((t) => t.id));
  const sources = new Set<string>();
  for (const s of d.sources) {
    if (sources.has(s.id)) erreurs.push(`source ${s.id} : identifiant en double.`);
    sources.add(s.id);
    if (!/^https:\/\//.test(s.url ?? "")) erreurs.push(`source ${s.id} : adresse non https.`);
    if (!DATE_ISO.test(s.date ?? "")) erreurs.push(`source ${s.id} : date invalide.`);
    if (!NATURES.has(s.nature)) erreurs.push(`source ${s.id} : nature inconnue (${s.nature}).`);
    if (!s.media?.trim() || !s.titre?.trim()) erreurs.push(`source ${s.id} : média ou titre manquant.`);
  }

  const candidats = new Set<string>();
  for (const c of d.candidats) {
    if (candidats.has(c.id)) erreurs.push(`candidat ${c.id} : identifiant en double.`);
    candidats.add(c.id);
    for (const p of c.positions) {
      const ou = `${c.id} « ${p.texte?.slice(0, 40)} »`;
      if (!themes.has(p.theme)) erreurs.push(`${ou} : thème inconnu (${p.theme}).`);
      if (!sources.has(p.source)) erreurs.push(`${ou} : source inconnue (${p.source}).`);
      if (p.type !== "citation" && p.type !== "resume") erreurs.push(`${ou} : type inconnu.`);
      if (!p.texte?.trim()) erreurs.push(`${c.id} : position vide.`);
    }
  }

  for (const f of d.analyse.fractures) {
    for (const camp of [f.pour, f.contre]) {
      for (const m of camp.membres) {
        if (!candidats.has(m.cand)) erreurs.push(`fracture « ${f.question} » : candidat inconnu (${m.cand}).`);
        if (!sources.has(m.source)) erreurs.push(`fracture « ${f.question} » : source inconnue (${m.source}).`);
      }
    }
  }
  for (const p of d.analyse.placements) {
    if (!candidats.has(p.cand)) erreurs.push(`placement : candidat inconnu (${p.cand}).`);
    for (const v of [p.x, p.y]) {
      if (v !== null && !(Number.isInteger(v) && v >= -2 && v <= 2)) {
        erreurs.push(`placement ${p.cand} : valeur hors de la grille (${v}).`);
      }
    }
    for (const s of [...(p.sx ?? []), ...(p.sy ?? [])]) {
      if (!sources.has(s)) erreurs.push(`placement ${p.cand} : source inconnue (${s}).`);
    }
  }
  for (const dv of d.divergences) {
    for (const point of dv.points) {
      for (const [, id] of point.matchAll(/\[([a-z0-9-]+)\]/g)) {
        if (!sources.has(id)) erreurs.push(`divergence « ${dv.titre} » : source inconnue [${id}].`);
      }
    }
  }
  return erreurs;
}

// ─── Application des propositions acceptées ─────────────────────────────────

export type ResultatApplication = {
  donnees: Donnees;
  appliquees: string[];
  refusees: { id: string; raison: string }[];
};

/**
 * Applique, dans l'ordre des propositions, celles dont l'id est accepté.
 * Une opération sensible acceptée SANS accord explicite est refusée, et dite.
 * Une opération qui ne trouve pas sa cible est refusée, jamais devinée.
 * Le résultat est revalidé : la moindre incohérence lève une erreur.
 */
export function appliquerPropositions(
  donnees: Donnees,
  propositions: Propositions,
  choix: { acceptees: string[]; accordsSensibles?: string[]; date: string },
): ResultatApplication {
  const d: Donnees = JSON.parse(JSON.stringify(donnees));
  const acceptees = new Set(choix.acceptees);
  const accords = new Set(choix.accordsSensibles ?? []);
  const appliquees: string[] = [];
  const refusees: { id: string; raison: string }[] = [];

  const inconnues = [...acceptees].filter((id) => !propositions.operations.some((o) => o.id === id));
  for (const id of inconnues) refusees.push({ id, raison: "aucune proposition ne porte cet identifiant" });

  for (const o of propositions.operations) {
    if (!acceptees.has(o.id)) continue;
    if (estSensible(o) && !accords.has(o.id)) {
      refusees.push({ id: o.id, raison: "opération sensible sans accord explicite" });
      continue;
    }
    const echec = appliquerUne(d, o);
    if (echec) refusees.push({ id: o.id, raison: echec });
    else appliquees.push(o.id);
  }

  if (appliquees.length > 0) d.etat = choix.date;
  const erreurs = validerDonnees(d);
  if (erreurs.length) throw new Error("Données incohérentes après application :\n- " + erreurs.join("\n- "));
  return { donnees: d, appliquees, refusees };
}

function trouverCandidat(d: Donnees, id: string): Candidat | undefined {
  return d.candidats.find((c) => c.id === id);
}

function trouverFracture(d: Donnees, question: string): Fracture | undefined {
  return d.analyse.fractures.find((f) => f.question === question);
}

/** Renvoie la raison d'un échec, ou null. Modifie `d` sur place. */
function appliquerUne(d: Donnees, o: Operation): string | null {
  switch (o.op) {
    case "ajouter_source": {
      if (d.sources.some((s) => s.id === o.source.id)) return `la source ${o.source.id} existe déjà`;
      if (d.sources.some((s) => s.url === o.source.url)) return "une source a déjà cette adresse";
      d.sources.push(o.source);
      return null;
    }
    case "ajouter_position": {
      const c = trouverCandidat(d, o.candidat);
      if (!c) return `candidat inconnu (${o.candidat})`;
      if (c.positions.some((p) => normaliser(p.texte) === normaliser(o.position.texte))) return "position déjà présente";
      c.positions.push(o.position);
      return null;
    }
    case "modifier_position":
    case "retirer_position": {
      const c = trouverCandidat(d, o.candidat);
      if (!c) return `candidat inconnu (${o.candidat})`;
      const i = c.positions.findIndex((p) => p.texte === o.ancienTexte);
      if (i < 0) return "position à modifier introuvable (texte différent)";
      if (o.op === "modifier_position") c.positions[i] = o.position;
      else c.positions.splice(i, 1);
      return null;
    }
    case "ajouter_divergence": {
      if (d.divergences.some((x) => x.titre === o.divergence.titre)) return "divergence déjà présente";
      d.divergences.push(o.divergence);
      return null;
    }
    case "modifier_divergence": {
      const i = d.divergences.findIndex((x) => x.titre === o.titre);
      if (i < 0) return "divergence introuvable";
      d.divergences[i] = o.divergence;
      return null;
    }
    case "modifier_non_couvert": {
      const i = d.nonCouverts.findIndex((x) => x.nom === o.nom);
      if (o.texte === null) {
        if (i < 0) return "entrée « non couverts » introuvable";
        d.nonCouverts.splice(i, 1);
      } else if (i < 0) d.nonCouverts.push({ nom: o.nom, texte: o.texte });
      else d.nonCouverts[i] = { nom: o.nom, texte: o.texte };
      return null;
    }
    case "modifier_placement": {
      const i = d.analyse.placements.findIndex((p) => p.cand === o.placement.cand);
      if (i < 0) d.analyse.placements.push(o.placement);
      else d.analyse.placements[i] = o.placement;
      return null;
    }
    case "ajouter_membre_fracture":
    case "retirer_membre_fracture": {
      const f = trouverFracture(d, o.question);
      if (!f) return "ligne de fracture introuvable";
      const camp = f[o.camp];
      if (o.op === "ajouter_membre_fracture") {
        const autre = o.camp === "pour" ? f.contre : f.pour;
        if (autre.membres.some((m) => m.cand === o.membre.cand)) return "candidat déjà dans l'autre camp";
        if (camp.membres.some((m) => m.cand === o.membre.cand)) return "candidat déjà dans ce camp";
        camp.membres.push(o.membre);
      } else {
        const i = camp.membres.findIndex((m) => m.cand === o.cand);
        if (i < 0) return "candidat absent de ce camp";
        camp.membres.splice(i, 1);
      }
      return null;
    }
    case "ajouter_candidat": {
      if (trouverCandidat(d, o.candidat.id)) return "candidat déjà présent";
      d.candidats.push(o.candidat);
      return null;
    }
    case "retirer_candidat": {
      const i = d.candidats.findIndex((c) => c.id === o.candidat);
      if (i < 0) return "candidat introuvable";
      d.candidats.splice(i, 1);
      // Rien ne doit pointer vers un candidat retiré : la validation le refuserait.
      d.analyse.placements = d.analyse.placements.filter((p) => p.cand !== o.candidat);
      for (const f of d.analyse.fractures) {
        f.pour.membres = f.pour.membres.filter((m) => m.cand !== o.candidat);
        f.contre.membres = f.contre.membres.filter((m) => m.cand !== o.candidat);
      }
      return null;
    }
    default:
      return `opération inconnue (${(o as { op: string }).op})`;
  }
}

// ─── Vérification des citations ─────────────────────────────────────────────

/**
 * Forme comparable d'un texte : casse, accents composés, apostrophes et
 * guillemets typographiques, espaces insécables, ponctuation finale.
 */
export function normaliser(texte: string): string {
  return texte
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[   ]/g, " ")
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Fragments entre guillemets français (« … ») ou droits ("…"). */
export function fragmentsCites(texte: string): string[] {
  const fragments: string[] = [];
  for (const [, f] of texte.matchAll(/«\s*([^»]+?)\s*»/g)) fragments.push(f);
  for (const [, f] of texte.matchAll(/"([^"]+)"/g)) fragments.push(f);
  // Une coupe ([…], (...), …) sépare deux morceaux qui se vérifient à part.
  return fragments
    .flatMap((f) => f.split(/\s*(?:\[\s*(?:…|\.\.\.)\s*\]|\(\s*(?:…|\.\.\.)\s*\)|…|\.\.\.)\s*/))
    .map((f) => f.replace(/[\s.,;:!?]+$/, "").trim())
    .filter((f) => f.length >= 3);
}

export type VerdictCitation =
  | { statut: "verifiee" }
  | { statut: "introuvable"; manquants: string[] }
  | { statut: "sans_guillemets" };

/**
 * Chaque fragment entre guillemets doit figurer MOT POUR MOT (à la
 * normalisation près) dans le texte de la source. Un résumé, sans guillemets,
 * ne se vérifie pas ainsi : il revient à l'éditeur.
 */
export function verifierCitation(texte: string, texteSource: string): VerdictCitation {
  const fragments = fragmentsCites(texte);
  if (fragments.length === 0) return { statut: "sans_guillemets" };
  const source = normaliser(texteSource);
  const manquants = fragments.filter((f) => !source.includes(normaliser(f)));
  return manquants.length ? { statut: "introuvable", manquants } : { statut: "verifiee" };
}

/** Texte lisible d'une page HTML (pour la vérification), sans dépendance. */
export function texteDuHtml(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&rsquo;|&#8217;/g, "’")
    .replace(/&laquo;/g, "«")
    .replace(/&raquo;/g, "»")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

// ─── Rapport soumis à l'éditeur ─────────────────────────────────────────────

function resumeOperation(o: Operation, d: Donnees): string {
  const nom = (id: string) => d.candidats.find((c) => c.id === id)?.nom ?? id;
  switch (o.op) {
    case "ajouter_source":
      return `Nouvelle source [${o.source.id}] : ${o.source.media}, « ${o.source.titre} » (${o.source.date}) ${o.source.url}`;
    case "ajouter_position":
      return `${nom(o.candidat)} · ${o.position.theme} · ${o.position.type} : ${o.position.texte} [${o.position.source}]`;
    case "modifier_position":
      return `${nom(o.candidat)} · remplacer « ${o.ancienTexte} » par : ${o.position.texte} [${o.position.source}]`;
    case "retirer_position":
      return `${nom(o.candidat)} · retirer « ${o.ancienTexte} »`;
    case "ajouter_divergence":
      return `Nouvelle divergence : ${o.divergence.titre}`;
    case "modifier_divergence":
      return `Divergence « ${o.titre} » réécrite`;
    case "modifier_non_couvert":
      return o.texte === null ? `Retirer « ${o.nom} » des non couverts` : `Non couverts · ${o.nom} : ${o.texte}`;
    case "modifier_placement":
      return `CARTE · ${nom(o.placement.cand)} → x ${o.placement.x ?? "—"}, y ${o.placement.y ?? "—"}`;
    case "ajouter_membre_fracture":
      return `FRACTURE « ${o.question} » · ${nom(o.membre.cand)} rejoint « ${o.camp} » : ${o.membre.texte} [${o.membre.source}]`;
    case "retirer_membre_fracture":
      return `FRACTURE « ${o.question} » · ${nom(o.cand)} quitte « ${o.camp} »`;
    case "ajouter_candidat":
      return `LISTE · ajouter ${o.candidat.nom} (${o.candidat.parti})`;
    case "retirer_candidat":
      return `LISTE · retirer ${nom(o.candidat)}`;
  }
}

/** Rapport en markdown : une ligne par proposition, sensibles à part. */
export function rapportMarkdown(
  p: Propositions,
  d: Donnees,
  verifications: Record<string, string> = {},
): string {
  const ordinaires = p.operations.filter((o) => !estSensible(o));
  const sensibles = p.operations.filter(estSensible);
  const ligne = (o: Operation) => {
    const v = verifications[o.id] ? ` — vérification : ${verifications[o.id]}` : "";
    const motif = o.motif ? `\n  _${o.motif}_` : "";
    return `- **${o.id}** ${resumeOperation(o, d)}${v}${motif}`;
  };
  const parties = [`## Veille IA du ${p.semaine}`];
  if (p.fenetre) parties.push(`Période couverte : du ${p.fenetre.du} au ${p.fenetre.au}.`);
  if (p.operations.length === 0) parties.push("Aucune nouveauté sourcée cette semaine. La page ne change pas.");
  if (ordinaires.length) parties.push("### Propositions", ...ordinaires.map(ligne));
  if (sensibles.length) {
    parties.push(
      "### Sensibles (carte, fractures, liste des candidats) — accord explicite exigé",
      ...sensibles.map(ligne),
    );
  }
  if (p.ecartees?.length) {
    parties.push(
      "### Écartées",
      ...p.ecartees.map((e) => `- ${e.candidat} : ${e.texte}${e.url ? ` (${e.url})` : ""} — ${e.raison}`),
    );
  }
  if (p.requetes?.length) parties.push("### Requêtes (identiques pour chaque candidat)", ...p.requetes.map((r) => `- ${r}`));
  return parties.join("\n\n");
}
