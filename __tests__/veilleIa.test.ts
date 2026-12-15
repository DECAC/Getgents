import {
  appliquerPropositions,
  extraireDonnees,
  fragmentsCites,
  rapportMarkdown,
  remplacerDonnees,
  texteDuHtml,
  validerDonnees,
  verifierCitation,
  type Donnees,
  type Propositions,
} from "@/lib/veilleIa";

function donnees(): Donnees {
  return {
    etat: "2026-12-15",
    themes: [
      { id: "vision", libelle: "Vision" },
      { id: "regles", libelle: "Règles et libertés" },
    ],
    sources: [
      { id: "lcp", media: "LCP", titre: "Débat", date: "2026-12-04", url: "https://lcp.fr/a", nature: "presse" },
    ],
    candidats: [
      {
        id: "attal",
        nom: "Gabriel Attal",
        parti: "Renaissance",
        positions: [{ theme: "vision", type: "citation", texte: "« la dominer »", source: "lcp" }],
      },
      { id: "lisnard", nom: "David Lisnard", parti: "Nouvelle Énergie", positions: [] },
    ],
    analyse: {
      fractures: [
        {
          question: "Alléger les règles ?",
          pour: { libelle: "Alléger", membres: [{ cand: "attal", texte: "moins de règles", source: "lcp" }] },
          contre: { libelle: "Encadrer", membres: [] },
        },
      ],
      axes: {},
      placements: [{ cand: "attal", x: 1, y: null, sx: ["lcp"] }],
    },
    divergences: [{ titre: "Chiffres", points: ["250 000 postes [lcp]."] }],
    nonCouverts: [{ nom: "Fabien Roussel (PCF)", texte: "aucune position trouvée." }],
  };
}

const nouvelleSource = {
  id: "monde",
  media: "Le Monde",
  titre: "Entretien",
  date: "2026-12-18",
  url: "https://www.lemonde.fr/x",
  nature: "presse" as const,
};

function propositions(): Propositions {
  return {
    semaine: "2026-12-21",
    operations: [
      { id: "p1", op: "ajouter_source", source: nouvelleSource },
      {
        id: "p2",
        op: "ajouter_position",
        candidat: "lisnard",
        position: { theme: "regles", type: "citation", texte: "« libérer l'innovation »", source: "monde" },
      },
      { id: "p3", op: "modifier_placement", placement: { cand: "attal", x: 2, y: null, sx: ["lcp"] } },
      {
        id: "p4",
        op: "ajouter_membre_fracture",
        question: "Alléger les règles ?",
        camp: "pour",
        membre: { cand: "lisnard", texte: "libérer l'innovation", source: "monde" },
      },
      { id: "p5", op: "modifier_non_couvert", nom: "Fabien Roussel (PCF)", texte: null },
    ],
  };
}

describe("bloc de données", () => {
  it("se lit et se réécrit sans toucher au reste de la page", () => {
    const html = `<html><p>avant</p><script type="application/json" id="donnees">${JSON.stringify(donnees())}</script><p>après</p></html>`;
    const d = extraireDonnees(html);
    d.etat = "2026-12-21";
    const nouveau = remplacerDonnees(html, d);
    expect(nouveau).toContain("<p>avant</p>");
    expect(nouveau).toContain("<p>après</p>");
    expect(extraireDonnees(nouveau).etat).toBe("2026-12-21");
  });

  it("échappe un « </script> » cité, qui fermerait le bloc", () => {
    const html = `<script type="application/json" id="donnees">{}</script><p>fin</p>`;
    const d = donnees();
    d.candidats[0].positions[0].texte = "« </script><img src=x> »";
    const nouveau = remplacerDonnees(html, d);
    expect(nouveau.match(/<\/script>/g)).toHaveLength(1);
    expect(extraireDonnees(nouveau).candidats[0].positions[0].texte).toBe("« </script><img src=x> »");
  });
});

describe("validation", () => {
  it("accepte des données cohérentes", () => {
    expect(validerDonnees(donnees())).toEqual([]);
  });

  it("refuse une source citée qui n'existe pas, partout où elle est citée", () => {
    const d = donnees();
    d.candidats[0].positions[0].source = "fantome";
    d.analyse.placements[0].sx = ["fantome"];
    d.divergences[0].points = ["x [fantome]"];
    const erreurs = validerDonnees(d);
    expect(erreurs.filter((e) => e.includes("fantome"))).toHaveLength(3);
  });

  it("refuse un placement hors de la grille -2..2", () => {
    const d = donnees();
    d.analyse.placements[0].x = 3;
    expect(validerDonnees(d).join()).toMatch(/hors de la grille/);
  });
});

describe("application des propositions", () => {
  it("n'applique que les propositions acceptées, et date la page", () => {
    const r = appliquerPropositions(donnees(), propositions(), { acceptees: ["p1", "p2"], date: "2026-12-21" });
    expect(r.appliquees).toEqual(["p1", "p2"]);
    expect(r.donnees.etat).toBe("2026-12-21");
    expect(r.donnees.candidats[1].positions).toHaveLength(1);
    expect(r.donnees.nonCouverts).toHaveLength(1);
  });

  it("refuse une opération sensible acceptée SANS accord explicite", () => {
    const r = appliquerPropositions(donnees(), propositions(), {
      acceptees: ["p1", "p2", "p3", "p4"],
      date: "2026-12-21",
    });
    expect(r.appliquees).toEqual(["p1", "p2"]);
    expect(r.refusees.map((x) => x.id)).toEqual(["p3", "p4"]);
    expect(r.donnees.analyse.placements[0].x).toBe(1);
    expect(r.donnees.analyse.fractures[0].pour.membres).toHaveLength(1);
  });

  it("applique une opération sensible avec accord explicite", () => {
    const r = appliquerPropositions(donnees(), propositions(), {
      acceptees: ["p1", "p3", "p4"],
      accordsSensibles: ["p3", "p4"],
      date: "2026-12-21",
    });
    expect(r.donnees.analyse.placements[0].x).toBe(2);
    expect(r.donnees.analyse.fractures[0].pour.membres.map((m) => m.cand)).toEqual(["attal", "lisnard"]);
  });

  it("ne laisse jamais passer une page incohérente", () => {
    // p2 cite la source « monde », que p1 aurait créée.
    expect(() => appliquerPropositions(donnees(), propositions(), { acceptees: ["p2"], date: "2026-12-21" })).toThrow(
      /source inconnue \(monde\)/,
    );
  });

  it("refuse une modification dont la cible a changé, sans deviner", () => {
    const p: Propositions = {
      semaine: "2026-12-21",
      operations: [{ id: "m1", op: "retirer_position", candidat: "attal", ancienTexte: "« autre chose »" }],
    };
    const r = appliquerPropositions(donnees(), p, { acceptees: ["m1", "zz"], date: "2026-12-21" });
    expect(r.appliquees).toEqual([]);
    expect(r.refusees.map((x) => x.id).sort()).toEqual(["m1", "zz"]);
    expect(r.donnees.etat).toBe("2026-12-15");
  });

  it("refuse de placer un candidat dans les deux camps d'une fracture", () => {
    const p: Propositions = {
      semaine: "2026-12-21",
      operations: [
        {
          id: "f1",
          op: "ajouter_membre_fracture",
          question: "Alléger les règles ?",
          camp: "contre",
          membre: { cand: "attal", texte: "x", source: "lcp" },
        },
      ],
    };
    const r = appliquerPropositions(donnees(), p, { acceptees: ["f1"], accordsSensibles: ["f1"], date: "2026-12-21" });
    expect(r.refusees[0].raison).toMatch(/autre camp/);
  });

  it("retirer un candidat retire aussi ses placements et ses camps", () => {
    const p: Propositions = { semaine: "2026-12-21", operations: [{ id: "c1", op: "retirer_candidat", candidat: "attal" }] };
    const r = appliquerPropositions(donnees(), p, { acceptees: ["c1"], accordsSensibles: ["c1"], date: "2026-12-21" });
    expect(r.donnees.candidats.map((c) => c.id)).toEqual(["lisnard"]);
    expect(r.donnees.analyse.placements).toEqual([]);
    expect(r.donnees.analyse.fractures[0].pour.membres).toEqual([]);
  });
});

describe("vérification des citations", () => {
  const page = texteDuHtml(
    "<article><p>Il a déclaré&nbsp;: «&nbsp;La question, c&rsquo;est est-ce qu&rsquo;on se donne les moyens de la dominer.&nbsp;»</p><script>var x='la dominer ou la subir'</script></article>",
  );

  it("vérifie une citation exacte malgré apostrophes et espaces typographiques", () => {
    expect(verifierCitation("« La question, c'est est-ce qu'on se donne les moyens de la dominer »", page)).toEqual({
      statut: "verifiee",
    });
  });

  it("vérifie à part les morceaux d'une citation coupée", () => {
    expect(verifierCitation("« La question […] les moyens de la dominer »", page).statut).toBe("verifiee");
  });

  it("signale le fragment introuvable, y compris dans un script de la page", () => {
    expect(verifierCitation("« la dominer ou la subir »", page)).toEqual({
      statut: "introuvable",
      manquants: ["la dominer ou la subir"],
    });
  });

  it("laisse un résumé à l'éditeur", () => {
    expect(verifierCitation("Plan de 200 milliards sur dix ans.", page).statut).toBe("sans_guillemets");
  });

  it("ignore les fragments trop courts pour prouver quoi que ce soit", () => {
    expect(fragmentsCites("des « IA » et « un vrai marché européen »")).toEqual(["un vrai marché européen"]);
  });
});

describe("rapport", () => {
  it("sépare les sensibles et dit quand rien n'a changé", () => {
    const r = rapportMarkdown(propositions(), donnees(), { p2: "vérifiée" });
    expect(r).toMatch(/### Sensibles[\s\S]*\*\*p3\*\*[\s\S]*\*\*p4\*\*/);
    expect(r).toContain("David Lisnard · regles · citation");
    expect(r).toContain("vérification : vérifiée");
    expect(rapportMarkdown({ semaine: "2026-12-21", operations: [] }, donnees())).toContain("La page ne change pas");
  });
});
