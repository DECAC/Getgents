jest.mock("marked", () => ({ marked: { parse: (md: string) => md } }));
jest.mock("@/lib/server/captureApercu", () => ({
  lireTexteRendu: jest.fn(async () => ({ ok: true, texte: "Titre rendu\n\nParagraphe   écrit par le script." })),
  capturerApercuPublic: jest.fn(async () => {
    // Un vrai en-tête PNG (signature + IHDR 900 × 720) : assez pour la mise en page.
    const png = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
    png.writeUInt32BE(13, 8);
    png.write("IHDR", 12, "ascii");
    png.writeUInt32BE(900, 16);
    png.writeUInt32BE(720, 20);
    return { ok: true, png, element: true };
  }),
}));

import { lireAdresse, signerAdresse } from "@/lib/adresseSignee";
import { iconeDeLaPage, taillePng, descriptionPublique, editeurValide, pagesPubliquesOuvertes, problemeAdresse, texteStatique, adresseDepuisTitre } from "@/lib/pagePublique";
import { slugProbleme } from "@/lib/slug";
import { definirProtection } from "@/lib/server/accesPartage";
import { mettreAJourPage, trouverOuCreerPage } from "@/lib/server/pages";
import { actualiserTexte, depublierPage, imagePublique, lirePublication, pagePubliqueParAdresse, pagesPubliquesActives, publierPage } from "@/lib/server/pagesPubliques";
import { lireTexteRendu } from "@/lib/server/captureApercu";

describe("page publique : règles pures", () => {
  it("coupée sauf PAGES_PUBLIQUES=1", () => {
    expect(pagesPubliquesOuvertes(undefined)).toBe(false);
    expect(pagesPubliquesOuvertes("true")).toBe(false);
    expect(pagesPubliquesOuvertes("1")).toBe(true);
  });

  it("adresse : format des gents, mots officiels refusés, réservations de la racine permises", () => {
    expect(problemeAdresse("ia-presidentielle-2027")).toBeNull();
    expect(problemeAdresse("annuaire")).toBeNull();
    expect(problemeAdresse("getgents")).toBe("reserve");
    expect(problemeAdresse("contact")).toBe("reserve");
    expect(problemeAdresse("Majuscules")).toBe("format");
    expect(problemeAdresse("ab")).toBe("trop-court");
    expect(problemeAdresse("a".repeat(49))).toBe("trop-long");
    expect(adresseDepuisTitre("L'IA chez les candidats à la présidentielle 2027")).toBe("l-ia-chez-les-candidats-a-la-presidentielle-2027");
  });

  it("« p » est réservé à la racine (sinon un gent prendrait /p)", () => {
    expect(slugProbleme("p")).not.toBeNull();
  });

  it("éditeur obligatoire, sans lien ni e-mail", () => {
    expect(editeurValide("  Un   lecteur ").ok).toBe(true);
    expect(editeurValide("").ok).toBe(false);
    expect(editeurValide("moi@exemple.fr").ok).toBe(false);
    expect(editeurValide("https://site").ok).toBe(false);
    expect(editeurValide("<b>x</b>").ok).toBe(false);
  });

  it("texte statique : scripts et styles jetés, blocs séparés, entités décodées", () => {
    const t = texteStatique(
      `<html><head><title>x</title><style>p{}</style></head><body><h1>Titre</h1><script>var secret=1</script><p>Un &amp; deux&nbsp;l&#39;IA</p><script type="application/json">{"a":1}</script></body></html>`,
      "html"
    );
    expect(t).toBe("Titre\n\nUn & deux l'IA");
    expect(texteStatique("const A = () => <div/>", "react")).toBe("");
  });

  it("description coupée au mot", () => {
    const d = descriptionPublique("mot ".repeat(100), 30);
    expect(d.length).toBeLessThanOrEqual(30);
    expect(d.endsWith("…")).toBe(true);
    expect(d).not.toMatch(/mo…$/);
  });

  it("adresse signée d'un document public", () => {
    const j = signerAdresse({ t: "public", s: "ma-page" }, { cle: "k", origineApp: "https://getgents.ai", maintenant: 0 });
    const r = lireAdresse(j, "k", 1);
    expect(r.ok && r.adresse.t === "public" && r.adresse.s).toBe("ma-page");
  });
});

describe("page publique : icône d'onglet déclarée par la page", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#000091"/></svg>';
  it("lit une icône data: (SVG encodé ou base64, PNG)", () => {
    const enc = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    expect(iconeDeLaPage(`<head><link rel="icon" href="${enc}"></head>`)).toBe(enc);
    const b64 = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    expect(iconeDeLaPage(`<link href='${b64}' rel='shortcut icon'>`)).toBe(b64);
    expect(iconeDeLaPage('<link rel="icon" href="data:image/png;base64,iVBORw0KGgo=">')).toBe("data:image/png;base64,iVBORw0KGgo=");
  });
  it("refuse une adresse externe, un SVG à script, une icône trop lourde, un autre rel", () => {
    expect(iconeDeLaPage('<link rel="icon" href="https://exemple.fr/i.png">')).toBeNull();
    const piege = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')}`;
    expect(iconeDeLaPage(`<link rel="icon" href="${piege}">`)).toBeNull();
    const onload = `data:image/svg+xml,${encodeURIComponent('<svg onload="x()"></svg>')}`;
    expect(iconeDeLaPage(`<link rel="icon" href="${onload}">`)).toBeNull();
    expect(iconeDeLaPage(`<link rel="icon" href="data:image/png;base64,${"A".repeat(17000)}">`)).toBeNull();
    expect(iconeDeLaPage(`<link rel="stylesheet" href="data:image/png;base64,AAAA">`)).toBeNull();
    expect(iconeDeLaPage("<p>rien</p>")).toBeNull();
  });
});

describe("page publique : publication (mémoire locale)", () => {
  const avant = process.env.PAGES_PUBLIQUES;
  afterAll(() => {
    if (avant === undefined) delete process.env.PAGES_PUBLIQUES;
    else process.env.PAGES_PUBLIQUES = avant;
  });

  const creer = async (owner: string, titre: string) =>
    (await trouverOuCreerPage(owner, { titre, format: "html", contenu: `<p>${titre} ${Math.random()}</p>`, origine: null, assistant: false })).page;

  it("plateforme fermée : publication refusée, rien n'est servi", async () => {
    delete process.env.PAGES_PUBLIQUES;
    const p = await creer("a", "Fermée");
    const r = await publierPage("a", p.id, { adresse: "fermee", editeur: "Auteur" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.raison).toBe("plateforme_fermee");
    expect(await pagePubliqueParAdresse("fermee")).toBeNull();
  });

  it("publie avec le texte RENDU, sert, dépublie tout de suite", async () => {
    process.env.PAGES_PUBLIQUES = "1";
    const p = await creer("a", "Candidats");
    expect((await lirePublication("a", p.id)).ok).toBe(true);
    const r = await publierPage("a", p.id, { adresse: "candidats-2027", editeur: "Un éditeur" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.publication.texteRendu).toBe(true);
      expect(r.publication.versionTexte).toBe(p.version);
    }
    const pub = await pagePubliqueParAdresse("candidats-2027");
    expect(pub?.texte).toBe("Titre rendu\n\nParagraphe écrit par le script.");
    expect(pub?.editeur).toBe("Un éditeur");
    expect((await pagesPubliquesActives()).map((x) => x.adresse)).toContain("candidats-2027");

    expect(await depublierPage("a", p.id)).toBe("ok");
    expect(await pagePubliqueParAdresse("candidats-2027")).toBeNull();
    expect((await pagesPubliquesActives()).map((x) => x.adresse)).not.toContain("candidats-2027");
    // Fermer la plateforme ferme aussi une page publiée.
    await publierPage("a", p.id, { adresse: "candidats-2027", editeur: "Un éditeur" });
    delete process.env.PAGES_PUBLIQUES;
    expect(await pagePubliqueParAdresse("candidats-2027")).toBeNull();
  });

  it("repli sur le texte statique quand le rendu échoue", async () => {
    process.env.PAGES_PUBLIQUES = "1";
    (lireTexteRendu as jest.Mock).mockResolvedValueOnce({ ok: false, raison: "erreur" });
    const p = await creer("a", "Statique");
    const r = await publierPage("a", p.id, { adresse: "statique", editeur: "Auteur" });
    expect(r.ok && r.publication.texteRendu).toBe(false);
    expect((await pagePubliqueParAdresse("statique"))?.texte).toMatch(/^Statique /);
  });

  it("adresse d'une autre page refusée ; page d'autrui introuvable ; page protégée refusée et retirée", async () => {
    process.env.PAGES_PUBLIQUES = "1";
    const p1 = await creer("a", "Une");
    const p2 = await creer("a", "Deux");
    expect((await publierPage("a", p1.id, { adresse: "unique-adresse", editeur: "Auteur" })).ok).toBe(true);
    const r = await publierPage("a", p2.id, { adresse: "unique-adresse", editeur: "Auteur" });
    expect(!r.ok && r.raison).toBe("adresse_prise");
    const autrui = await publierPage("b", p2.id, { adresse: "autre", editeur: "Autre" });
    expect(!autrui.ok && autrui.raison).toBe("introuvable");
    expect(await depublierPage("b", p1.id)).toBe("introuvable");

    expect(await definirProtection("a", p2.id, true)).toBe("ok");
    const prot = await publierPage("a", p2.id, { adresse: "protegee", editeur: "Auteur" });
    expect(!prot.ok && prot.raison).toBe("protegee");
    // Protection activée APRÈS publication : la page publique tombe.
    expect(await definirProtection("a", p1.id, true)).toBe("ok");
    expect(await pagePubliqueParAdresse("unique-adresse")).toBeNull();
  });

  it("image d'aperçu : faite à la publication, jamais servie pour une autre version, refaite au recalcul", async () => {
    process.env.PAGES_PUBLIQUES = "1";
    const p = await creer("a", "Carte");
    expect((await publierPage("a", p.id, { adresse: "carte-image", editeur: "Auteur" })).ok).toBe(true);
    const img = await imagePublique(p.id, p.version);
    expect(img?.element).toBe(true);
    expect(taillePng(img!.png)).toEqual({ largeur: 900, hauteur: 720 });
    const v2 = await mettreAJourPage("a", p.id, { contenu: "<p>Carte v2</p>" } as never);
    const version = (v2 as { version?: number } | null)?.version ?? p.version + 1;
    expect(await imagePublique(p.id, version)).toBeNull();
    await actualiserTexte("a", p.id);
    expect((await imagePublique(p.id, version))?.element).toBe(true);
  });
});
