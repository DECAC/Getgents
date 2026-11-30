import {
  consignePlanImages,
  devisVideo,
  dureePlan,
  planAFilmer,
  planPret,
  prixPlan,
  promptPlanVideo,
  qualitesPlans,
  suggererSoignes,
  validerPlan,
  validerProduction,
} from "@/lib/publicisteProduction";
import { contexteLivrable, premiereQuestion, validerEtat, ETAT_VIDE, resumeProjet } from "@/lib/publiciste";

describe("film vidéo : durées et prix des plans", () => {
  it("prend la durée Veo juste au-dessus de la scène, 8 s au plus", () => {
    expect([3.8, 4, 4.6, 6, 6.4, 7.8, 8, 12].map(dureePlan)).toEqual([4, 4, 6, 6, 8, 8, 8, 8]);
  });
  it("prix : 0,05 $/s en standard, 0,20 $/s en soigné", () => {
    expect(prixPlan(7.4, "std")).toBe(0.4);
    expect(prixPlan(7.4, "soigne")).toBe(1.6);
    expect(prixPlan(3.8, "std")).toBe(0.2);
  });
});

describe("plans soignés suggérés", () => {
  const sc = (id: string, voit: string) => ({ id, voit, duree: 6 });
  it("deux au plus : les mains d'abord, puis les visages", () => {
    const s = suggererSoignes([sc("s1", "Un atelier"), sc("s2", "Gros plan sur les mains qui tendent le couteau"), sc("s3", "Son visage s'éclaire"), sc("s4", "Les doigts sur la lame")]);
    expect(Object.keys(s)).toEqual(["s2", "s4"]);
  });
  it("le choix de l'auteur l'emporte sur la suggestion", () => {
    const scenes = [sc("s1", "Les mains"), sc("s2", "Un toit")];
    expect(qualitesPlans(scenes, undefined)).toEqual({ s1: "soigne", s2: "std" });
    expect(qualitesPlans(scenes, { s1: "std" })).toEqual({ s1: "std", s2: "std" });
  });
  it("devis : images, secondes filmées par qualité, musique", () => {
    const scenes = [
      { id: "s1", duree: 7.4 },
      { id: "s2", duree: 7.8 },
      { id: "s3", duree: 3.8 },
    ];
    const d = devisVideo(scenes, { s1: "std", s2: "soigne", s3: "std" }, 0);
    expect(d.map((l) => l.cout)).toEqual([0.42, 0.6, 1.6, 0.08, null, 0]);
    expect(d[1].libelle).toMatch(/2 plans standard, 12 s/);
  });
});

describe("état de la production vidéo", () => {
  const base = { lancee: "2026-11-30T10:00:00Z", images: { s1: { fichier: "image-s1-abc", voit: "x" } }, depense: 0 };
  it("garde un travail en cours, puis le fichier ; écarte un plan sans image", () => {
    const p = validerProduction({
      ...base,
      videos: {
        s1: { job: "gen-vid-123-abcDEF", qualite: "soigne", duree: 8, image: "image-s1-abc" },
        s2: { fichier: "video-s2-k", qualite: "std", duree: 4 },
        s3: { fichier: "video-s3-k", qualite: "std", duree: 5, image: "image-s3-a" },
      },
      figes: ["s4", "s4", "x"],
    })!;
    expect(p.videos).toEqual({ s1: { job: "gen-vid-123-abcDEF", qualite: "soigne", duree: 8, image: "image-s1-abc" } });
    expect(p.figes).toEqual(["s4"]);
  });
  it("un plan est à refilmer quand son image a changé ; gardé en image, jamais", () => {
    const p = validerProduction({ ...base, videos: { s1: { fichier: "video-s1-k", qualite: "std", duree: 8, image: "image-s1-abc" } } })!;
    expect(planAFilmer(p, "s1")).toBe(false);
    expect(planPret(p, "s1")?.fichier).toBe("video-s1-k");
    const p2 = { ...p, images: { s1: { fichier: "image-s1-new" } } };
    expect(planAFilmer(p2, "s1")).toBe(true);
    expect(planPret(p2, "s1")).toBeNull();
    expect(planAFilmer({ ...p2, figes: ["s1"] }, "s1")).toBe(false);
  });
});

describe("consignes du film vidéo", () => {
  it("le plan des images demande le mouvement quand le film est vidéo", () => {
    const sc = [{ id: "s1", titre: "T", duree: 6, voit: "x", vo: "", entend: "", trans: "", origine: { voit: "x", vo: "", entend: "", trans: "" } }];
    expect(consignePlanImages({ fond: {}, forme: {} } as never, {}, sc, true)).toMatch(/"mouvement"/);
    expect(consignePlanImages({ fond: {}, forme: {} } as never, {}, sc, false)).not.toMatch(/mouvement/);
    expect(validerPlan({ bible: "b", scenes: [{ id: "s1", nature: "dessin", prompt: "p", mouvement: "la main avance" }] })?.scenes.s1.mouvement).toBe("la main avance");
  });
  it("le prompt d'un plan tient le cadre jusqu'à la fin (dérive vue à l'essai du 30/11)", () => {
    const plan = { bible: "b", scenes: { s1: { nature: "dessin" as const, prompt: "p", mouvement: "La main avance." } } };
    const t = promptPlanVideo(plan, "s1", "voit", "sans tour Eiffel");
    expect(t).toMatch(/La main avance/);
    expect(t).toMatch(/personne n'entre ni ne sort/);
    expect(t).toMatch(/reste un dessin/);
    expect(t).toMatch(/sans tour Eiffel/);
  });
});

describe("livrable (étape 0)", () => {
  it("est gardé, et un livrable inconnu est écarté", () => {
    expect(validerEtat({ ...ETAT_VIDE, livrable: "film-video", qualites: { s1: "soigne", s2: "bof" } })).toMatchObject({ livrable: "film-video", qualites: { s1: "soigne" } });
    expect(validerEtat({ ...ETAT_VIDE, livrable: "jeu" })?.livrable).toBeUndefined();
  });
  it("la première question et le contexte suivent le livrable", () => {
    expect(premiereQuestion("film-video")).toMatch(/Vous voulez un film vidéo/);
    expect(premiereQuestion("indecis")).toMatch(/je vous proposerai/i);
    expect(contexteLivrable("film-images")).toMatch(/Ne redemande pas la forme/);
    expect(contexteLivrable("indecis")).toMatch(/Film vidéo/);
  });
  it("la liste des projets compte les plans filmés", () => {
    const etat = validerEtat({
      ...ETAT_VIDE,
      livrable: "film-video",
      valide: true,
      etape: "production",
      storyboard: {
        bulle: ["a"],
        scenes: ["s1", "s2"].map((id) => ({ id, titre: "T", duree: 4, voit: "v", vo: "", entend: "", trans: "", origine: { voit: "v", vo: "", entend: "", trans: "" } })),
        commentaire: "",
      },
      production: {
        lancee: "2026-11-30T10:00:00Z",
        images: { s1: { fichier: "image-s1-a", voit: "v" }, s2: { fichier: "image-s2-a", voit: "v" } },
        videos: { s1: { fichier: "video-s1-a", qualite: "std", duree: 4, image: "image-s1-a" } },
        musique: { fichier: "musique-complete-a", cout: 0.08 },
        depense: 0,
      },
    })!;
    expect(resumeProjet(etat).libelle).toBe("Production · 1 plan filmé sur 2");
  });
});
