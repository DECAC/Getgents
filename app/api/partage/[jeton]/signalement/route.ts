import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { nomCookie } from "@/lib/accesCode";
import { decisionCourriel, empreinteIp, empreinteSaisie, ipDe, MESSAGE_SAISIE, PAR_PAGE_JOUR, saisieValide, type SaisieSignalement } from "@/lib/signalements";
import { courrielAuteur } from "@/lib/server/activitePages";
import { decisionAcces } from "@/lib/server/accesPartage";
import { lireArtefact } from "@/lib/server/artefactsPartages";
import { sendBrevoEmail } from "@/lib/server/brevo";
import { avecMessagesTraduits } from "@/lib/server/routeLecteur";
import { enregistrerSignalement, selSignalements, signalementsActifs } from "@/lib/server/signalementsPages";
import { getUser } from "@/lib/server/session";

/**
 * Un LECTEUR envoie un signalement depuis le formulaire DESSINÉ par la page
 * (`window.getgents.signaler`, relayé par la page du lien). Mêmes gardes que
 * le document (lien valide, code validé si la page est protégée) ; plusieurs
 * signalements par lien, sans nom. Débit et doublons vérifiés dans la table.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function courriel(titrePage: string, s: SaisieSignalement, lienFiche: string): { objet: string; html: string } {
  return {
    objet: `Signalement : ${s.titre}`.slice(0, 180),
    html:
      `<p>Un lecteur a envoyé un signalement sur votre page <b>${echapper(titrePage)}</b>.</p>` +
      `<p style="margin:12px 0 4px"><b>${echapper(s.titre)}</b></p>` +
      `<blockquote style="margin:0 0 12px 8px;padding-left:12px;border-left:3px solid #ccc">${echapper(s.description).replace(/\n/g, "<br>")}</blockquote>` +
      // La source n'est PAS un lien cliquable : elle vient d'un inconnu.
      `<p style="margin:0 0 12px">Source : ${s.source ? `<code>${echapper(s.source)}</code>` : "aucune"}</p>` +
      `<p style="color:#555">Rien n'est vérifié : la source est celle que le lecteur a donnée.</p>` +
      `<p><a href="${echapper(lienFiche)}">Voir les signalements dans Getgents</a></p>`,
  };
}

function avertissement(titrePage: string, lienFiche: string): { objet: string; html: string } {
  return {
    objet: `Beaucoup de signalements aujourd'hui sur « ${titrePage} »`.slice(0, 180),
    html:
      `<p>Votre page <b>${echapper(titrePage)}</b> a reçu plus de 20 signalements en 24 heures. Les suivants ne vous sont plus envoyés par e-mail aujourd'hui ; ils restent tous dans la fiche (${PAR_PAGE_JOUR} par jour au plus).</p>` +
      `<p><a href="${echapper(lienFiche)}">Voir les signalements dans Getgents</a></p>`,
  };
}

const journal = (event: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ tag: "getgents:signalement", event, ...extra }));

async function traiter(req: Request, props: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await props.params;
  const a = await lireArtefact(jeton).catch(() => null);
  if (!a?.pageId || !a.ownerId) return NextResponse.json({ error: "Ce lien n'existe pas ou a expiré." }, { status: 404 });
  if ((await decisionAcces(a, (await cookies()).get(nomCookie(a.jeton))?.value)) !== "ouvert")
    return NextResponse.json({ error: "Accès protégé : validez votre code." }, { status: 403 });
  if (!(await signalementsActifs(a.pageId).catch(() => false)))
    return NextResponse.json({ error: "L'auteur ne reçoit pas de signalements sur cette page." }, { status: 409 });
  const moi = await getUser();
  if (moi && moi.id === a.ownerId)
    return NextResponse.json(
      { error: "Vous êtes l'auteur de cette page : votre signalement n'est pas enregistré. Ouvrez le lien en navigation privée pour essayer." },
      { status: 409 }
    );

  const v = saisieValide(await req.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ error: MESSAGE_SAISIE[v.refus] }, { status: 400 });
  const ip = empreinteIp(selSignalements(), a.pageId, ipDe(req.headers.get("x-forwarded-for")));
  const r = await enregistrerSignalement(a.pageId, a.jeton, v.saisie, empreinteSaisie(v.saisie), ip).catch((e) => {
    journal("erreur", { detail: (e as Error).message });
    return null;
  });
  if (!r) return NextResponse.json({ error: "Votre signalement n'a pas pu être envoyé. Réessayez dans un instant." }, { status: 503 });
  if (!r.ok) {
    journal("refus", { refus: r.refus });
    if (r.refus === "doublon") return NextResponse.json({ error: "Ce signalement a déjà été envoyé." }, { status: 409 });
    if (r.refus === "debit_lecteur") return NextResponse.json({ error: "Trop de signalements envoyés : réessayez dans une heure." }, { status: 429 });
    if (r.refus === "plafond_page")
      return NextResponse.json({ error: "Cette page a reçu trop de signalements aujourd'hui : réessayez demain." }, { status: 429 });
    return NextResponse.json({ error: "Les signalements sont momentanément indisponibles sur cette page." }, { status: 503 });
  }

  // L'e-mail ne conditionne pas le signalement : il est gardé, la fiche l'affiche.
  const decision = decisionCourriel(r.dejaAujourdhui);
  let notifie = false;
  if (decision !== "taire") {
    const adresse = await courrielAuteur(a.ownerId).catch(() => null);
    if (adresse) {
      const fiche = `${new URL(req.url).origin}/pages/${a.pageId}`;
      const c = decision === "envoyer" ? courriel(a.titre, v.saisie, fiche) : avertissement(a.titre, fiche);
      notifie = (await sendBrevoEmail(adresse, c.objet, c.html).catch(() => ({ ok: false }))).ok;
    }
  }
  journal("recu", { source: !!v.saisie.source, courriel: decision, notifie });
  return NextResponse.json({ ok: true, id: r.id });
}

/** Messages d'erreur dans la langue du lecteur (lot anglais 1). */
export const POST = avecMessagesTraduits(traiter);
