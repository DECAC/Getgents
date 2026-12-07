import { isBrevoConfigured, sendBrevoEmail } from "@/lib/server/brevo";
import { baseUrl } from "@/lib/server/apercuLien";
import { aujourdhuiParis, changementsAAnnoncer, dateLisible, libelleComplet, libelleCourt, trainParId, type Changement } from "@/lib/covoit/horaires";
import { destinatairesChangement, destinatairesNouvelleAnnonce, type Accord, type Annonce, type Compte } from "@/lib/covoit/regles";
import {
  accordsDe,
  annoncesEntre,
  changementAnnonce,
  comptesComplets,
  marquerChangement,
  noterDestinataires,
} from "@/lib/server/covoit/stockage";

/**
 * Semur-Montbard — notifications par e-mail (lot 1). Les notifications
 * « push » du téléphone viendront au lot 2. Un échec d'envoi ne fait jamais
 * échouer l'action qui l'a déclenché : il est journalisé, sans adresse.
 */

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

export const adresseService = () => `${baseUrl()}/semur-montbard`;

function gabarit(titre: string, lignes: string[]): string {
  return (
    `<div lang="fr" style="font-family:system-ui,sans-serif;font-size:15px;color:#111827;line-height:1.5;max-width:520px">` +
    `<p style="font-weight:700;font-size:17px;margin:0 0 12px">${esc(titre)}</p>` +
    lignes.map((l) => `<p style="margin:0 0 10px">${esc(l)}</p>`).join("") +
    `<p style="margin:18px 0"><a href="${adresseService()}" style="background:#111827;color:#ffffff;padding:12px 18px;border-radius:6px;text-decoration:none;font-weight:600">Ouvrir Semur-Montbard</a></p>` +
    `<p style="color:#4B5563;font-size:13px;margin:0">Vous recevez cet e-mail parce que vous utilisez Semur-Montbard. ` +
    `Pour ne plus en recevoir : votre profil → « Me prévenir par e-mail ».</p></div>`
  );
}

async function envoyer(c: Compte, objet: string, titre: string, lignes: string[], evenement: string): Promise<boolean> {
  if (!c.notifEmail) return false;
  if (process.env.NODE_ENV !== "production" && !isBrevoConfigured()) {
    console.log(`[getgents:semur-montbard] e-mail de développement (${evenement}) → ${c.prenom || "?"} : ${objet}`);
    return true;
  }
  const r = await sendBrevoEmail(c.email, objet, gabarit(titre, lignes));
  if (!r.ok) console.error(JSON.stringify({ tag: "getgents:semur-montbard", event: "email_echoue", evenement, note: r.note }));
  return r.ok;
}

const quand = (a: Annonce) => {
  const t = trainParId(a.trainId);
  return `${dateLisible(a.jour)}, ${t ? libelleCourt(t, a.jour).toLowerCase() : "train"}`;
};

/** Nouvelle annonce : les personnes concernées par ce train ce jour-là. */
export async function prevenirNouvelleAnnonce(annonce: Annonce, auteur: Compte): Promise<number> {
  try {
    const [comptes, annonces] = await Promise.all([comptesComplets(), annoncesEntre(annonce.jour, annonce.jour)]);
    const accords = await accordsDe(annonces.map((a) => a.id));
    const cibles = destinatairesNouvelleAnnonce(annonce, comptes, annonces, accords);
    const offre = annonce.sorte === "offre";
    const titre = offre
      ? `${auteur.prenom} propose ${annonce.places} place${(annonce.places ?? 0) > 1 ? "s" : ""}`
      : `${auteur.prenom} cherche une place`;
    const lignes = [
      `Pour ${quand(annonce)}.`,
      offre ? `Départ ${annonce.depart}. Rendez-vous communiqué après accord.` : "Si vous conduisez ce jour-là, proposez-lui une place.",
      "Vous recevez cet e-mail parce que vous suivez ce train (la cloche), ou que vous y avez une annonce.",
    ];
    const res = await Promise.all(cibles.map((c) => envoyer(c, `${titre} — ${dateLisible(annonce.jour)}`, titre, lignes, "nouvelle_annonce")));
    const n = res.filter(Boolean).length;
    console.log(JSON.stringify({ tag: "getgents:semur-montbard", event: "annonce_publiee", sorte: annonce.sorte, prevenus: n }));
    return n;
  } catch (e) {
    console.error(JSON.stringify({ tag: "getgents:semur-montbard", event: "prevenir_echoue", detail: (e as Error).message }));
    return 0;
  }
}

/** Une demande d'accord vient d'arriver : l'auteur de l'annonce est prévenu. */
export async function prevenirDemande(annonce: Annonce, auteur: Compte, demandeur: Compte): Promise<void> {
  const offre = annonce.sorte === "offre";
  const titre = offre ? `${demandeur.prenom} demande une place` : `${demandeur.prenom} vous propose une place`;
  await envoyer(auteur, titre, titre, [`Pour ${quand(annonce)}.`, "Acceptez ou refusez dans l'application. Vos numéros ne sont échangés qu'après votre accord."], "demande");
}

export async function prevenirReponse(annonce: Annonce, auteur: Compte, demandeur: Compte, accepte: boolean): Promise<void> {
  const titre = accepte ? `${auteur.prenom} a accepté` : `${auteur.prenom} n'a pas pu accepter`;
  const lignes = accepte
    ? [`C'est convenu pour ${quand(annonce)}.`, `Le numéro de ${auteur.prenom}${annonce.sorte === "offre" ? " et l'adresse du rendez-vous sont" : " est"} dans l'application.`]
    : [`Pour ${quand(annonce)}.`, "D'autres trajets sont peut-être proposés : regardez dans l'application."];
  await envoyer(demandeur, titre, titre, lignes, accepte ? "acceptation" : "refus");
}

/** Une place convenue est annulée (par l'une ou l'autre partie) : l'autre est prévenue. */
export async function prevenirAnnulation(annonce: Annonce, qui: Compte, autre: Compte): Promise<void> {
  const titre = `${qui.prenom} a annulé`;
  await envoyer(autre, titre, titre, [`Le trajet prévu pour ${quand(annonce)} n'a plus lieu.`, "Regardez dans l'application si d'autres trajets sont proposés."], "annulation");
}

/** L'auteur a modifié son offre : les passagers acceptés lisent la nouvelle heure et le nouveau lieu. */
export async function prevenirModification(annonce: Annonce, auteur: Compte, passagers: Compte[]): Promise<void> {
  const titre = `${auteur.prenom} a modifié le rendez-vous`;
  const lignes = [`Pour ${quand(annonce)} : ${annonce.depart}, ${annonce.adresse}.`, `${annonce.places} place${(annonce.places ?? 0) > 1 ? "s" : ""} en tout.`];
  for (const p of passagers) await envoyer(p, titre, titre, lignes, "modification");
}

/** Une annonce avec des accords est annulée par son auteur : chacun est prévenu. */
export async function prevenirAnnonceAnnulee(annonce: Annonce, auteur: Compte, accords: Accord[], comptes: Map<string, Compte>): Promise<void> {
  for (const a of accords) {
    if (a.annonceId !== annonce.id || (a.statut !== "envoyee" && a.statut !== "acceptee")) continue;
    const c = comptes.get(a.compteId);
    if (c) await prevenirAnnulation(annonce, auteur, c);
  }
}

/**
 * Tâche horaire : chaque changement d'horaire de lib/covoit/horaires.ts est
 * annoncé UNE fois (marqué AVANT l'envoi : deux passages concurrents ne
 * prévient pas deux fois ; un envoi en échec n'est pas rejoué).
 */
export async function annoncerChangementsHoraires(maintenant = new Date()): Promise<void> {
  try {
    const aujourdhui = aujourdhuiParis(maintenant);
    for (const ch of changementsAAnnoncer(aujourdhui)) {
      if (await changementAnnonce(ch.signature)) continue;
      if (!(await marquerChangement(ch.signature))) continue;
      const n = await envoyerChangement(ch);
      await noterDestinataires(ch.signature, n);
      console.log(JSON.stringify({ tag: "getgents:semur-montbard", event: "changement_annonce", signature: ch.signature, prevenus: n }));
    }
  } catch (e) {
    console.error(JSON.stringify({ tag: "getgents:semur-montbard", event: "changements_echoues", detail: (e as Error).message }));
  }
}

async function envoyerChangement(ch: Changement): Promise<number> {
  const train = trainParId(ch.trainId);
  if (!train) return 0;
  const [comptes, annonces] = await Promise.all([comptesComplets(), annoncesEntre(ch.du, "9999-12-31")]);
  const accords = await accordsDe(annonces.map((a) => a.id));
  const cibles = destinatairesChangement(ch.trainId, ch.du, comptes, annonces, accords);
  const avant = ch.avant
    ? train.sens === "aller"
      ? `${ch.avant.depart} Montbard → ${ch.avant.arrivee} Paris`
      : `${ch.avant.depart} Paris → ${ch.avant.arrivee} Montbard`
    : null;
  const titre = `Changement d'horaire à partir du ${dateLisible(ch.du)}`;
  const lignes = [
    avant ? `Le train ${avant} devient ${libelleComplet(train, ch.du)}.` : `Nouveau train : ${libelleComplet(train, ch.du)}.`,
    "Les annonces publiées sur ce train suivent le nouvel horaire. Vérifiez votre heure de départ avec vos covoitureurs.",
  ];
  const res = await Promise.all(cibles.map((c) => envoyer(c, titre, titre, lignes, "changement_horaire")));
  return res.filter(Boolean).length;
}
