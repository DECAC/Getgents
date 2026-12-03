import { ajouterJours, changementsAAnnoncer, dateLisible, jourSemaine, libelleComplet, periodeLe, trainParId, trainsDuJour, TRAINS } from "@/lib/covoit/horaires";
import {
  communeDe,
  destinatairesChangement,
  destinatairesNouvelleAnnonce,
  lireAnnonce,
  lireProfil,
  normaliserTelephone,
  placesRestantes,
  telephoneInternational,
  vueAnnonce,
  type Accord,
  type Annonce,
  type Compte,
} from "@/lib/covoit/regles";
import { alerteMatin, lireOpenMeteo, moinsChere, rapprocherStations, type HeureMeteo } from "@/lib/covoit/infosRoute";
import { createHmac } from "crypto";
import { lireSession, lireVerif, normaliserEmail, signerSession, signerVerif } from "@/lib/covoit/session";
import { hacherMotDePasse, lireMotDePasse, lireNom, verifierMotDePasse } from "@/lib/covoit/motDePasse";

const compte = (id: string, extra: Partial<Compte> = {}): Compte => ({
  id,
  email: `${id}@exemple.fr`,
  complet: true,
  nom: "",
  aMotDePasse: true,
  sessionVersion: 0,
  prenom: id,
  telephone: "06 12 34 56 78",
  frequence: "regulier",
  rythme: "fixes",
  jours: [1, 2, 4],
  role: "les2",
  trainAller: "aller-0705",
  trainRetour: "retour-soir",
  carburant: "gazole",
  notifEmail: true,
  ...extra,
});

const annonce = (id: string, extra: Partial<Annonce> = {}): Annonce => ({
  id,
  compteId: "marc",
  sorte: "offre",
  jour: "2026-12-08", // un mardi
  trainId: "aller-0705",
  places: 3,
  depart: "06:30",
  adresse: "4 rue des Tanneries, 21140 Semur-en-Auxois",
  annulee: false,
  creeLe: "2026-12-03T08:00:00Z",
  ...extra,
});

const accord = (id: string, compteId: string, statut: Accord["statut"], annonceId = "a1"): Accord => ({ id, annonceId, compteId, statut, creeLe: "" });

describe("horaires", () => {
  it("le retour du soir change le 13/12 et garde son identifiant", () => {
    const t = trainParId("retour-soir")!;
    expect(periodeLe(t, "2026-12-12")).toMatchObject({ depart: "18:52", arrivee: "19:54" });
    expect(periodeLe(t, "2026-12-13")).toMatchObject({ depart: "19:18", arrivee: "20:19" });
    expect(libelleComplet(t, "2026-12-14")).toBe("19:18 Paris → 20:19 Montbard");
  });

  it("les trains du jour sont triés par heure à Montbard", () => {
    const heures = trainsDuJour("2026-12-08").map((x) => x.train.id);
    expect(heures.slice(0, 3)).toEqual(["aller-0705", "retour-0652", "aller-0805"]); // le retour de 06:52 arrive à 07:55
    expect(heures).toHaveLength(TRAINS.length);
  });

  it("annonce un changement à venir, une fois, et oublie un changement ancien", () => {
    const ch = changementsAAnnoncer("2026-12-03");
    expect(ch).toHaveLength(1);
    expect(ch[0]).toMatchObject({ trainId: "retour-soir", du: "2026-12-13", avant: { depart: "18:52" } });
    expect(changementsAAnnoncer("2027-01-15")).toHaveLength(0);
  });

  it("dates", () => {
    expect(jourSemaine("2026-12-08")).toBe(2);
    expect(jourSemaine("2026-12-13")).toBe(7);
    expect(ajouterJours("2026-12-31", 1)).toBe("2027-01-01");
    expect(dateLisible("2026-12-01")).toBe("mardi 1er décembre");
  });
});

describe("saisies", () => {
  it("téléphone français", () => {
    expect(normaliserTelephone("0612345678")).toBe("06 12 34 56 78");
    expect(normaliserTelephone("+33 6 12 34 56 78")).toBe("06 12 34 56 78");
    expect(normaliserTelephone("12345")).toBeNull();
    expect(telephoneInternational("06 12 34 56 78")).toBe("+33612345678");
  });

  it("profil : un régulier à jours fixes doit cocher un jour ; un train du mauvais sens est ignoré", () => {
    const base = { prenom: " Claire ", telephone: "0611223344", frequence: "regulier", rythme: "fixes", role: "passager" };
    expect(lireProfil({ ...base, jours: [] }).ok).toBe(false);
    const ok = lireProfil({ ...base, jours: [2, 2, 9, 1], trainAller: "retour-soir", trainRetour: "retour-soir" });
    expect(ok.ok && ok.valeur).toMatchObject({ prenom: "Claire", jours: [1, 2], trainAller: null, trainRetour: "retour-soir", carburant: "gazole" });
    const occ = lireProfil({ ...base, frequence: "occasionnel", jours: [1] });
    expect(occ.ok && occ.valeur).toMatchObject({ rythme: null, jours: [] });
  });

  it("annonce : jour dans l'horizon, train en circulation, offre complète", () => {
    const j = "2026-12-03";
    expect(lireAnnonce({ sorte: "demande", jour: "2026-12-02", trainId: "aller-0705" }, j).ok).toBe(false);
    expect(lireAnnonce({ sorte: "demande", jour: "2026-12-30", trainId: "aller-0705" }, j).ok).toBe(false);
    expect(lireAnnonce({ sorte: "demande", jour: "2026-12-08", trainId: "inconnu" }, j).ok).toBe(false);
    expect(lireAnnonce({ sorte: "offre", jour: "2026-12-08", trainId: "aller-0705", places: 3, depart: "6h30", adresse: "Semur" }, j).ok).toBe(false);
    const ok = lireAnnonce({ sorte: "offre", jour: "2026-12-08", trainId: "aller-0705", places: 3, depart: "06:30", adresse: "Place, 21140 Semur-en-Auxois" }, j);
    expect(ok.ok).toBe(true);
  });

  it("commune : seulement ce qui suit le code postal, sinon rien", () => {
    expect(communeDe("4 rue des Tanneries, 21140 Semur-en-Auxois")).toBe("Semur-en-Auxois");
    expect(communeDe("Gare de Montbard, 21500 Montbard")).toBe("Montbard");
    expect(communeDe("chez moi, 4 rue des Tanneries")).toBeNull();
  });
});

describe("ce que chacun voit", () => {
  const comptes = new Map(["marc", "sophie", "julien"].map((id) => [id, compte(id, { telephone: id === "marc" ? "06 98 76 54 32" : "06 11 22 33 44" })]));

  it("avant accord : ni numéro ni adresse, seulement la commune", () => {
    const v = vueAnnonce(annonce("a1"), [accord("x", "sophie", "envoyee")], comptes, "sophie");
    expect(v.contact).toBeNull();
    expect(v.adresse).toBeNull();
    expect(v.lieu).toBe("Semur-en-Auxois");
    expect(v.recus).toEqual([]);
    expect(JSON.stringify(v)).not.toContain("06 98");
  });

  it("accord accepté : la passagère voit le numéro et l'adresse, le conducteur voit son numéro", () => {
    const accords = [accord("x", "sophie", "acceptee"), accord("y", "julien", "envoyee")];
    const vS = vueAnnonce(annonce("a1"), accords, comptes, "sophie");
    expect(vS.contact).toEqual({ prenom: "marc", telephone: "06 98 76 54 32" });
    expect(vS.adresse).toContain("Tanneries");
    const vJ = vueAnnonce(annonce("a1"), accords, comptes, "julien");
    expect(vJ.contact).toBeNull();
    expect(JSON.stringify(vJ)).not.toContain("06 11");
    const vM = vueAnnonce(annonce("a1"), accords, comptes, "marc");
    expect(vM.recus).toEqual([
      { id: "x", prenom: "sophie", statut: "acceptee", telephone: "06 11 22 33 44" },
      { id: "y", prenom: "julien", statut: "envoyee", telephone: null },
    ]);
    expect(vM.restantes).toBe(2);
  });

  it("places restantes : seules les acceptées comptent", () => {
    expect(placesRestantes(annonce("a1", { places: 1 }), [accord("x", "sophie", "acceptee"), accord("y", "julien", "envoyee")])).toBe(0);
  });
});

describe("qui prévenir", () => {
  it("une offre : les passagers réguliers de ce train ce jour-là, et ceux qui le cherchent", () => {
    const comptes = [
      compte("marc"),
      compte("sophie", { role: "passager" }), // mardi, train habituel : oui
      compte("paul", { role: "passager", jours: [3] }), // pas le mardi
      compte("lea", { role: "conducteur" }), // ne monte pas
      compte("zoe", { role: "passager", trainAller: "aller-0805" }), // autre train
      compte("tom", { frequence: "occasionnel", rythme: null, jours: [], trainAller: null }), // cherche ce train
      compte("ana", { role: "passager", notifEmail: false }),
      compte("eve", { role: "passager", complet: false }),
    ];
    const offre = annonce("a1");
    const demandeTom = annonce("d1", { compteId: "tom", sorte: "demande", places: null, depart: null, adresse: null });
    const ids = destinatairesNouvelleAnnonce(offre, comptes, [offre, demandeTom], []).map((c) => c.id);
    expect(ids.sort()).toEqual(["sophie", "tom"]);
  });

  it("une demande : les conducteurs réguliers, et ceux qui proposent ce train avec une place", () => {
    const comptes = [compte("tom", { role: "passager" }), compte("marc", { role: "conducteur" }), compte("lea", { role: "passager" }), compte("max", { role: "conducteur", jours: [5], trainAller: null })];
    const demande = annonce("d1", { compteId: "tom", sorte: "demande", places: null });
    const offreMax = annonce("o1", { compteId: "max" });
    const ids = destinatairesNouvelleAnnonce(demande, comptes, [demande, offreMax], []).map((c) => c.id);
    expect(ids.sort()).toEqual(["marc", "max"]);
    // offre pleine : max n'est plus concerné
    const plein = destinatairesNouvelleAnnonce(demande, comptes, [demande, { ...offreMax, places: 1 }], [accord("z", "lea", "acceptee", "o1")]).map((c) => c.id);
    expect(plein).toEqual(["marc"]);
  });

  it("un changement d'horaire : train habituel, annonces et accords sur ce train", () => {
    const comptes = [compte("a"), compte("b", { trainRetour: null }), compte("c", { trainRetour: null }), compte("d", { trainRetour: null })];
    const an = annonce("r1", { compteId: "b", trainId: "retour-soir", jour: "2026-12-14" });
    const avant = annonce("r0", { compteId: "d", trainId: "retour-soir", jour: "2026-12-10" });
    const ids = destinatairesChangement("retour-soir", "2026-12-13", comptes, [an, avant], [accord("q", "c", "acceptee", "r1")]).map((c) => c.id);
    expect(ids.sort()).toEqual(["a", "b", "c"]);
  });
});

describe("bandeau route et carburant", () => {
  const heures = (jour: string, t: number, code = 0, pluieVeille = 0): HeureMeteo[] => [
    { heure: `${jour}T00:00`, temperature: t + 2, precipitation: pluieVeille, code: 61 },
    ...[6, 7, 8, 9].map((h) => ({ heure: `${jour}T0${h}:00`.replace("T010", "T10"), temperature: t, precipitation: 0, code })),
  ];
  it("verglas possible : froid et humide", () => {
    expect(alerteMatin("2026-12-08", heures("2026-12-08", -3, 0, 1))).toMatchObject({ niveau: "alerte" });
    expect(alerteMatin("2026-12-08", heures("2026-12-08", -3, 0, 1))!.texte).toContain("−3 °C, verglas possible");
  });
  it("froid sec : pas d'alerte ; neige et brouillard : alerte", () => {
    expect(alerteMatin("2026-12-08", heures("2026-12-08", -3))).toMatchObject({ niveau: "rien" });
    expect(alerteMatin("2026-12-08", heures("2026-12-08", 0, 73))!.texte).toContain("neige");
    expect(alerteMatin("2026-12-08", heures("2026-12-08", 5, 45))!.texte).toContain("brouillard");
    expect(alerteMatin("2026-12-09", heures("2026-12-08", 5))).toBeNull();
  });
  it("lit la forme d'Open-Meteo", () => {
    expect(lireOpenMeteo({ hourly: { time: ["2026-12-08T06:00"], temperature_2m: [-1], precipitation: [0.2], weather_code: [71] } })).toEqual([
      { heure: "2026-12-08T06:00", temperature: -1, precipitation: 0.2, code: 71 },
    ]);
    expect(lireOpenMeteo({})).toEqual([]);
  });
  it("rapproche les stations par code postal et adresse, et trouve la moins chère", () => {
    const st = rapprocherStations([
      { cp: "21140", adresse: "19 Avenue du Général Mazillier", gazole_prix: 1.689, gazole_maj: "2026-12-03T07:00:00+00:00", e10_prix: 1.759 },
      { cp: "21140", adresse: "4 route de Dijon", gazole_prix: 1.669 },
      { cp: "21500", adresse: "Route de Semur", gazole_prix: 1.702 },
      { cp: "21500", adresse: "ZAC La Côte", gazole_prix: "abc" },
    ]);
    expect(st.map((x) => x.id)).toEqual(["inter-semur", "total-semur", "total-crepand"]);
    expect(st.every((x) => x.connue)).toBe(true);
    expect(moinsChere(st, "gazole")).toEqual({ nom: "TotalEnergies · Semur, route de Dijon", prix: 1.669 });
    expect(moinsChere(st, "e10")?.nom).toBe("Intermarché · Semur");
    expect(moinsChere(st, "sp98")).toBeNull();
    expect(moinsChere(st, "electrique")).toBeNull();
  });
  it("garde une station non reconnue et lit les prix à virgule", () => {
    const st = rapprocherStations([
      { id: "21500004", cp: "21500", ville: "MONTBARD", adresse: "AVENUE MARECHAL FOCH", gazole_prix: "1,712" },
      { cp: "21140", adresse: "Voie Georges Pompidou", gazole_prix: "1.655", e10_prix: 1.73 },
      { cp: "21140", adresse: "Rue sans prix" },
    ]);
    expect(st.map((x) => [x.id, x.connue])).toEqual([
      ["avia-semur", true],
      ["21500004", false],
    ]);
    expect(st[1].nom).toBe("Avenue Marechal Foch · Montbard");
    expect(st[1].prix.gazole).toBe(1.712);
    expect(moinsChere(st, "gazole")?.prix).toBe(1.655);
  });
});

describe("session", () => {
  it("signée, échue, retouchée", () => {
    const v = signerSession("k", "abc", 3, 2000);
    expect(lireSession("k", v, 1000)).toEqual({ id: "abc", version: 3 });
    expect(lireSession("k", v.replace(".3.", ".4."), 1000)).toBeNull();
    expect(lireSession("k", v, 3000)).toBeNull();
    expect(lireSession("autre", v, 1000)).toBeNull();
    expect(lireSession("k", v.replace("abc", "abd"), 1000)).toBeNull();
    expect(lireSession("", v, 1000)).toBeNull();
  });
  it("lit encore les cookies d'avant le mot de passe, en version 0", () => {
    const sig = createHmac("sha256", "k").update("semur-montbard:abc:2000").digest("base64url");
    expect(lireSession("k", `abc.2000.${sig}`, 1000)).toEqual({ id: "abc", version: 0 });
    expect(lireSession("k", `abc.2000.${sig}x`, 1000)).toBeNull();
  });
  it("la preuve d'adresse ne vaut pas session, ni l'inverse", () => {
    const v = signerVerif("k", "abc", 2000);
    expect(lireVerif("k", v, 1000)).toBe("abc");
    expect(lireVerif("k", v, 3000)).toBeNull();
    expect(lireSession("k", v, 1000)).toBeNull();
    expect(lireVerif("k", signerSession("k", "abc", 0, 2000), 1000)).toBeNull();
  });
  it("adresse e-mail", () => {
    expect(normaliserEmail(" Claire@Exemple.FR ")).toBe("claire@exemple.fr");
    expect(normaliserEmail("pas-une-adresse")).toBeNull();
  });
});

describe("mot de passe", () => {
  it("haché puis vérifié, jamais en clair", async () => {
    const h = await hacherMotDePasse("cheval-batterie");
    expect(h.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(h).not.toContain("cheval");
    expect(await verifierMotDePasse("cheval-batterie", h)).toBe(true);
    expect(await verifierMotDePasse("cheval-batteri", h)).toBe(false);
    expect(await verifierMotDePasse("cheval-batterie", null)).toBe(false);
    expect(await verifierMotDePasse("x", "md5$abc")).toBe(false);
    expect(await hacherMotDePasse("cheval-batterie")).not.toBe(h); // sel
  });
  it("longueur seulement, prénom et nom bornés", () => {
    expect(lireMotDePasse("court").ok).toBe(false);
    expect(lireMotDePasse("huit-car").ok).toBe(true);
    expect(lireMotDePasse("x".repeat(201)).ok).toBe(false);
    expect(lireNom("  Jean   Pierre ", "prénom")).toEqual({ ok: true, valeur: "Jean Pierre" });
    expect(lireNom(" ", "nom").ok).toBe(false);
  });
});
