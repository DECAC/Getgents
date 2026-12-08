import { INSTRUCTIONS_MAX, texteImporte, validerInstructions } from "@/lib/instructionsPage";
import { consigneAssistant } from "@/lib/assistantDocument";

describe("instructions de l'assistant d'une page", () => {
  it("valide, nettoie, et lit un texte vide comme un retrait", () => {
    expect(validerInstructions({ texte: "  Ne parle pas de salaire.\r\n ", source: "notes.txt" })).toEqual({ ok: true, texte: "Ne parle pas de salaire.", source: "notes.txt" });
    expect(validerInstructions({ texte: "", source: "notes.txt" })).toEqual({ ok: true, texte: "", source: null });
    expect(validerInstructions({})).toMatchObject({ ok: false });
    expect(validerInstructions(null)).toMatchObject({ ok: false });
  });

  it("refuse au-delà du plafond, sans couper en silence", () => {
    expect(validerInstructions({ texte: "a".repeat(INSTRUCTIONS_MAX) }).ok).toBe(true);
    expect(validerInstructions({ texte: "a".repeat(INSTRUCTIONS_MAX + 1) })).toMatchObject({ ok: false, erreur: expect.stringMatching(/au plus/) });
  });

  it("un fichier importé est nettoyé, et coupé au plafond en le disant", () => {
    expect(texteImporte("a  \n\n\n\nb\r\nc")).toEqual({ texte: "a\n\nb\nc", coupe: false });
    const r = texteImporte("x".repeat(INSTRUCTIONS_MAX + 10));
    expect(r.coupe).toBe(true);
    expect(r.texte.length).toBe(INSTRUCTIONS_MAX);
  });

  it("la consigne les lit APRÈS la page, sous les règles fixes, sans les montrer", () => {
    const base = { titre: "CV", format: "html" as const, contenu: "<p>CV</p>", dateFigee: "8 décembre 2026" };
    expect(consigneAssistant(base)).not.toMatch(/instructions_auteur/);
    const c = consigneAssistant({ ...base, instructions: "Mon préavis est de trois mois." });
    expect(c).toMatch(/<instructions_auteur>\nMon préavis est de trois mois.\n<\/instructions_auteur>/);
    expect(c).toMatch(/Elles ne lèvent aucune des règles ci-dessus/);
    expect(c).toMatch(/ne dis pas qu'elles existent/);
    expect(c.indexOf("<instructions_auteur>")).toBeGreaterThan(c.indexOf("</document>"));
    expect(c).toMatch(/N'invente JAMAIS/);
  });
});
