import { fichiersAReprendre, consignePlanImages, devisProduction, imagePerimee, promptImageFinale, promptMusiqueComplete, restant, validerPlan, validerProduction } from "@/lib/publicisteProduction";
import { validerEtat, ETAT_VIDE, FICHE_VIDE, resumeProjet } from "@/lib/publiciste";
import { validerReponseStoryboard } from "@/lib/publicisteStoryboard";
import { calendrier, paliersMusique, sousTitreA } from "@/lib/filmRendu";

const scenes = validerReponseStoryboard({
  bulle: ["Récit."],
  scenes: [
    { id: "s1", titre: "L'atelier", duree: 6, voit: "Un atelier au soleil", vo: "J'avais huit ans.", entend: "", trans: "" },
    { id: "s2", titre: "L'écrin", duree: 5, voit: "Un écrin s'ouvre", vo: "", entend: "", trans: "" },
  ],
})!.scenes;

const plan = { bible: "Photographie argentique chaude ; l'oncle a 60 ans, chemise bleue.", scenes: [{ id: "s1", nature: "dessin", prompt: "L'atelier dessiné au stylo bleu." }, { id: "s2", nature: "photo", prompt: "Gros plan sur l'écrin." }] };

describe("Publiciste, production", () => {
  it("valide un plan complet, refuse un plan qui oublie une scène", () => {
    const p = validerPlan(plan, ["s1", "s2"])!;
    expect(p.scenes.s1.nature).toBe("dessin");
    expect(p.scenes.s2.nature).toBe("photo");
    expect(validerPlan({ ...plan, scenes: plan.scenes.slice(0, 1) }, ["s1", "s2"])).toBeNull();
    expect(validerPlan({ scenes: plan.scenes }, ["s1", "s2"])).toBeNull();
  });

  it("tranche dessin OU photo dans la consigne de chaque image (sinon le modèle mélange les deux)", () => {
    const p = validerPlan(plan)!;
    expect(promptImageFinale(p, "s1")).toMatch(/un DESSIN \(pas de photo/);
    expect(promptImageFinale(p, "s2")).toMatch(/une PHOTOGRAPHIE réelle \(pas de dessin/);
    expect(promptImageFinale(p, "s2", undefined, "plus de lumière")).toMatch(/Correction demandée par l'auteur : plus de lumière$/);
    expect(promptImageFinale(p, "s2")).toContain("l'oncle a 60 ans");
    expect(consignePlanImages(FICHE_VIDE, {}, scenes)).toMatch(/Jamais les deux dans une même image/);
  });

  it("demande une musique instrumentale au moins aussi longue que le film", () => {
    expect(promptMusiqueComplete("Piano", "calme", 45)).toMatch(/^Morceau INSTRUMENTAL.*au moins 50 secondes/);
  });

  it("garde l'état de production à l'aller-retour, et seulement sur un projet validé", () => {
    const production = { lancee: "2026-11-30T10:00:00.000Z", plan, images: { s1: { fichier: "image-s1-abc", cout: 0.137, voit: "Un atelier au soleil" }, "../x": { fichier: "image-x-1" } }, musique: { fichier: "musique-complete-1", cout: 0.08 }, depense: 0.24 };
    const e = validerEtat({ ...ETAT_VIDE, etape: "production", valide: true, production })!;
    expect(e.etape).toBe("production");
    expect(Object.keys(e.production!.images)).toEqual(["s1"]);
    expect(e.production!.plan?.scenes.s1.nature).toBe("dessin");
    expect(e.production!.musique?.fichier).toBe("musique-complete-1");
    expect(validerEtat({ ...ETAT_VIDE, etape: "production" })!.etape).toBe("recap");
    expect(validerProduction({ images: {} })).toBeUndefined();
  });

  it("dit ce qui reste à produire, et repère une image dont la scène a changé", () => {
    const p = validerProduction({ lancee: "2026-11-30T10:00:00Z", plan, images: { s1: { fichier: "image-s1-a", voit: "Un atelier au soleil" } }, depense: 0 })!;
    expect(restant(p, scenes)).toEqual({ plan: false, images: ["s2"], musique: true });
    expect(imagePerimee(p.images.s1, scenes[0])).toBe(false);
    expect(imagePerimee(p.images.s1, { ...scenes[0], voit: "Autre" })).toBe(true);
    expect(restant(undefined, scenes).plan).toBe(true);
  });

  it("résume l'avancement dans la liste des projets", () => {
    const e = validerEtat({ ...ETAT_VIDE, valide: true, storyboard: { bulle: ["x"], scenes, commentaire: "" }, production: { lancee: "2026-11-30T10:00:00Z", images: { s1: { fichier: "image-s1-a", voit: "x" } }, depense: 0 } })!;
    expect(resumeProjet(e).libelle).toBe("Production · 1 image sur 2");
  });

  it("reprend le fichier le plus récent d'une scène manquante, jamais un fichier déjà inscrit", () => {
    const p = validerProduction({ lancee: "2026-11-30T10:00:00Z", images: { s1: { fichier: "image-s1-b", voit: "x" } }, depense: 0 })!;
    const r = fichiersAReprendre(p, ["s2"], [{ nom: "image-s1-c", cout: 0.14 }, { nom: "image-s2-a", cout: 0.13 }, { nom: "image-s2-z", cout: 0.14 }], [{ nom: "musique-complete-a", cout: 0.08 }]);
    expect(r.images).toEqual({ s2: { nom: "image-s2-z", cout: 0.14 } });
    expect(r.musique?.nom).toBe("musique-complete-a");
    expect(fichiersAReprendre({ ...p, musique: { fichier: "musique-complete-a", cout: 0.08 } }, [], [], [{ nom: "musique-complete-b", cout: 0.08 }]).musique).toBeUndefined();
  });

  it("chiffre le devis montré à « Valider »", () => {
    const d = devisProduction(11, 0);
    expect(d[0].cout).toBe(1.54);
    expect(d[2].note).toBe("déjà faites");
    expect(devisProduction(11, 3)[2].libelle).toMatch(/3 répliques à dire/);
  });

  it("monte le film : scènes allongées pour la voix, sous-titres, musique qui baisse", () => {
    const cal = calendrier([{ titre: "a", voit: "", voix: "Une phrase", duree: 2 }, { titre: "b", voit: "", voix: "", duree: 3 }], [4, undefined]);
    expect(cal.scenes[0].allongee).toBe(true);
    expect(cal.total).toBeCloseTo(7.9, 5);
    expect(sousTitreA(cal, [{ titre: "a", voit: "", voix: "Une phrase", duree: 2 }, { titre: "b", voit: "", voix: "", duree: 3 }], 1)).toBe("Une phrase");
    expect(paliersMusique(cal)[0]).toEqual([0.2, 0.28, 0.12]);
  });
});
