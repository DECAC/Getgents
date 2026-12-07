import { ajouterJours, changementsAAnnoncer, dateLisible, jourSemaine, libelleComplet, libelleCourt, periodeLe, trainParId, trainsDuJour, TRAINS } from "@/lib/covoit/horaires";
import { lienWhatsApp, messageWhatsApp, sousTitrePartage, titrePartage } from "@/lib/covoit/partage";
import {
  basculerSuivi,
  communeDe,
  destinatairesChangement,
  destinatairesNouvelleAnnonce,
  lireAnnonce,
  lireLot,
  lireModification,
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
import { lireSession, normaliserEmail, signerSession } from "@/lib/covoit/session";

const compte = (id: string, extra: Partial<Compte> = {}): Compte => ({
  id,
  email: `${id}@exemple.fr`,
  complet: true,
  sessionVersion: 0,
  prenom: id,
  telephone: "06 12 34 56 78",
  notifEmail: true,
  trainsSuivis: [],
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

  it("les trains du jour sont triés par heure de DÉPART (Paris pour un retour)", () => {
    const heures = trainsDuJour("2026-12-08").map((x) => x.train.id);
    expect(heures.slice(0, 3)).toEqual(["retour-0652", "aller-0705", "aller-0805"]); // le retour part de Paris à 06:52
    expect(libelleCourt(trainParId("retour-soir")!, "2026-12-08")).toBe("Retour · 18:52");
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

  it("profil : prénom et téléphone, rien d'autre ; l'e-mail est activé par défaut", () => {
    expect(lireProfil({ prenom: " ", telephone: "0611223344" }).ok).toBe(false);
    expect(lireProfil({ prenom: "Claire", telephone: "12" }).ok).toBe(false);
    const ok = lireProfil({ prenom: " Claire ", telephone: "0611223344", role: "passager", nom: "Martin" });
    expect(ok.ok && ok.valeur).toEqual({ prenom: "Claire", telephone: "06 11 22 33 44", notifEmail: true });
    const muet = lireProfil({ prenom: "Claire", telephone: "0611223344", notifEmail: false });
    expect(muet.ok && muet.valeur.notifEmail).toBe(false);
  });

  it("cloches : un train connu, ajouté ou retiré, dans l'ordre de l'horaire", () => {
    expect(basculerSuivi(["retour-soir"], "aller-0705", true)).toEqual(["aller-0705", "retour-soir"]);
    expect(basculerSuivi(["aller-0705", "aller-0705"], "aller-0705", true)).toEqual(["aller-0705"]);
    expect(basculerSuivi(["aller-0705", "retour-soir"], "aller-0705", false)).toEqual(["retour-soir"]);
    expect(basculerSuivi(["supprime-depuis"], "retour-soir", true)).toEqual(["retour-soir"]);
  });

  it("modifier une offre : pas sous le nombre de passagers acceptés", () => {
    const m = { places: 1, depart: "06:40", adresse: "Place Notre-Dame, 21140 Semur-en-Auxois" };
    expect(lireModification(m, 0).ok).toBe(true);
    const refus = lireModification(m, 2);
    expect(refus.ok).toBe(false);
    expect(!refus.ok && refus.erreur).toContain("2 passagers sont déjà acceptés");
    expect(lireModification({ ...m, depart: "6h40" }, 0).ok).toBe(false);
    expect(lireModification({ ...m, places: 7 }, 0).ok).toBe(false);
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

  it("lot : un aller et un retour, chacun sur un jour, le même ou un autre", () => {
    const j = "2026-12-03";
    const d = (jour: string, trainId: string) => ({ sorte: "demande", jour, trainId });
    const ok = lireLot([d("2026-12-09", "retour-1652"), d("2026-12-07", "aller-0705")], j);
    expect(ok.ok && ok.valeur.map((x) => `${x.jour} ${x.trainId}`)).toEqual(["2026-12-07 aller-0705", "2026-12-09 retour-1652"]);
    const meme = lireLot([d("2026-12-08", "retour-1652"), d("2026-12-08", "aller-0705")], j);
    expect(meme.ok && meme.valeur.map((x) => x.trainId)).toEqual(["aller-0705", "retour-1652"]);
    const deuxAllers = lireLot([d("2026-12-08", "aller-0705"), d("2026-12-09", "aller-0705")], j);
    expect(!deuxAllers.ok && deuxAllers.erreur).toBe("Un seul aller et un seul retour à la fois.");
    const melange = lireLot([d("2026-12-08", "aller-0705"), { sorte: "offre", jour: "2026-12-09", trainId: "retour-1652", places: 2, depart: "16:54", adresse: "Gare, 21500 Montbard" }], j);
    expect(melange.ok).toBe(false);
    expect(lireLot([], j).ok).toBe(false);
    expect(lireLot([d("2026-12-08", "aller-0705"), d("2026-12-30", "retour-1652")], j).ok).toBe(false);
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
      { id: "x", prenom: "sophie", statut: "acceptee", telephone: "06 11 22 33 44", creeLe: "" },
      { id: "y", prenom: "julien", statut: "envoyee", telephone: null, creeLe: "" },
    ]);
    expect(vM.restantes).toBe(2);
  });

  it("un visiteur sans compte voit ce que voit tout le monde, même d'une annonce acceptée", () => {
    const accords = [accord("x", "sophie", "acceptee")];
    const v = vueAnnonce(annonce("a1"), accords, comptes, null);
    expect(v).toMatchObject({ estMoi: false, monAccord: null, contact: null, adresse: null, recus: [], lieu: "Semur-en-Auxois", auteur: "marc" });
    expect(JSON.stringify(v)).not.toMatch(/06 \d\d|Tanneries/);
  });

  it("places restantes : seules les acceptées comptent", () => {
    expect(placesRestantes(annonce("a1", { places: 1 }), [accord("x", "sophie", "acceptee"), accord("y", "julien", "envoyee")])).toBe(0);
  });
});

describe("qui prévenir", () => {
  it("une offre : ceux qui suivent ce train (tous les jours), et ceux qui le cherchent ce jour-là", () => {
    const comptes = [
      compte("marc", { trainsSuivis: ["aller-0705"] }), // l'auteur : jamais
      compte("sophie", { trainsSuivis: ["aller-0705"] }),
      compte("zoe", { trainsSuivis: ["aller-0805"] }), // autre train
      compte("tom"), // cherche ce train
      compte("ana", { trainsSuivis: ["aller-0705"], notifEmail: false }),
      compte("eve", { trainsSuivis: ["aller-0705"], complet: false }),
    ];
    const offre = annonce("a1");
    const demandeTom = annonce("d1", { compteId: "tom", sorte: "demande", places: null, depart: null, adresse: null });
    const ids = destinatairesNouvelleAnnonce(offre, comptes, [offre, demandeTom], []).map((c) => c.id);
    expect(ids.sort()).toEqual(["sophie", "tom"]);
  });

  it("une demande : ceux qui suivent ce train, et ceux qui le proposent avec une place libre", () => {
    const comptes = [compte("tom"), compte("marc", { trainsSuivis: ["aller-0705"] }), compte("lea"), compte("max")];
    const demande = annonce("d1", { compteId: "tom", sorte: "demande", places: null });
    const offreMax = annonce("o1", { compteId: "max" });
    const ids = destinatairesNouvelleAnnonce(demande, comptes, [demande, offreMax], []).map((c) => c.id);
    expect(ids.sort()).toEqual(["marc", "max"]);
    // offre pleine : max n'est plus concerné
    const plein = destinatairesNouvelleAnnonce(demande, comptes, [demande, { ...offreMax, places: 1 }], [accord("z", "lea", "acceptee", "o1")]).map((c) => c.id);
    expect(plein).toEqual(["marc"]);
  });

  it("un changement d'horaire : train suivi, annonces et accords sur ce train", () => {
    const comptes = [compte("a", { trainsSuivis: ["retour-soir"] }), compte("b"), compte("c"), compte("d")];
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
    expect(moinsChere(st, "gazole")).toMatchObject({ nom: "TotalEnergies · Semur, route de Dijon", prix: 1.669 });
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
  it("lit encore les cookies sans version, en version 0", () => {
    const sig = createHmac("sha256", "k").update("semur-montbard:abc:2000").digest("base64url");
    expect(lireSession("k", `abc.2000.${sig}`, 1000)).toEqual({ id: "abc", version: 0 });
    expect(lireSession("k", `abc.2000.${sig}x`, 1000)).toBeNull();
  });
  it("adresse e-mail", () => {
    expect(normaliserEmail(" Claire@Exemple.FR ")).toBe("claire@exemple.fr");
    expect(normaliserEmail("pas-une-adresse")).toBeNull();
  });
});

describe("partage d'une place", () => {
  const base = (id: string, restantes: number) => {
    const train = trainParId(id)!;
    return { train, periode: periodeLe(train, "2026-12-09")!, jour: "2026-12-09", restantes, prenom: "Marie", lieu: "Semur-en-Auxois" };
  };
  it("titre : places, date, heure de départ du train", () => {
    expect(titrePartage(base("aller-0705", 3))).toBe("3 places pour le mercredi 9 décembre, train de 07:05");
    expect(titrePartage(base("retour-soir", 1))).toBe("1 place pour le mercredi 9 décembre, train de 18:52");
    expect(titrePartage(base("aller-0705", 0))).toBe("Complet pour le mercredi 9 décembre, train de 07:05");
  });
  it("le message WhatsApp finit par le lien, sans adresse ni numéro", () => {
    const m = messageWhatsApp(base("aller-0705", 2), "https://getgents.ai/semur-montbard/annonce/x");
    expect(m.endsWith("https://getgents.ai/semur-montbard/annonce/x")).toBe(true);
    expect(m.startsWith("🚗 2 places pour le mercredi 9 décembre, train de 07:05\n")).toBe(true);
    expect(sousTitrePartage(base("aller-0705", 2))).toContain("au départ de Semur-en-Auxois");
    expect(lienWhatsApp(m)).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});
