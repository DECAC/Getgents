import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { lireArtefact } from "@/lib/server/artefactsPartages";
import { cookies } from "next/headers";
import VuePartage from "./VuePartage";
import { utiliseChatIntegre } from "@/lib/mcpPartage";
import EcranCode from "./EcranCode";
import { ChoixLangue } from "./ChoixLangue";
import { amorcesParDefaut, dateLisible, heureLisible, textes } from "@/lib/langueLecteur";
import { choixDuCookie, langueDuLecteur } from "@/lib/server/langueLecteur";
import { decisionAcces, protectionActive } from "@/lib/server/accesPartage";
import { nomAuteur } from "@/lib/server/activitePages";
import { suggestionsDeLaPage } from "@/lib/server/suggestionsPages";
import { engagementDeLaPage, invitesAyantRepondu, reponseDuLien } from "@/lib/server/engagementPages";
import { signalementsActifs } from "@/lib/server/signalementsPages";
import { groupeDuLien } from "@/lib/server/groupesPages";
import { masquerEmail, nomCookie } from "@/lib/accesCode";
import { apercuPourJeton, baseUrl } from "@/lib/server/apercuLien";
import styles from "./partage.module.css";

/**
 * Un artefact partagé par le connecteur MCP, en pleine page.
 *
 * La page ne rend JAMAIS le contenu elle-même : elle l'encadre depuis
 * /api/partage/<jeton>/contenu, servi sous `sandbox`. Le cadre a son propre
 * attribut `sandbox` en plus — deux verrous indépendants. L'assistant du
 * document, s'il est activé, vit HORS du cadre, dans la page Getgents.
 */

export const dynamic = "force-dynamic";

/**
 * Aperçu du lien (WhatsApp, LinkedIn, Slack…) : titre et description de LA
 * page, vignette `opengraph-image.tsx`. Sans ces balises, l'aperçu reprenait
 * la description générique du site. Page protégée : titre seul ; lien
 * expiré ou révoqué : rien de la page (`lib/apercuLien.ts`).
 */
export async function generateMetadata(props: { params: Promise<{ jeton: string }> }): Promise<Metadata> {
  const { jeton } = await props.params;
  const base: Metadata = {
    metadataBase: new URL(baseUrl()),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
  const apercu = await apercuPourJeton(jeton);
  if (!apercu)
    return {
      ...base,
      title: "Lien privé · Getgents Pages",
      description: "Ce lien n'est plus valable : demandez-en un nouveau à la personne qui vous l'a envoyé.",
      openGraph: { title: "Lien privé · Getgents Pages", description: "Ce lien n'est plus valable.", siteName: "Getgents Pages", type: "website", locale: "fr_FR" },
    };
  const en = apercu.langue === "en";
  const titre = apercu.pour ? `${apercu.titre} · ${en ? "for" : "pour"} ${apercu.pour}` : apercu.titre;
  return {
    ...base,
    title: `${apercu.titre} · Getgents Pages`,
    description: apercu.description,
    openGraph: { title: titre, description: apercu.description, siteName: "Getgents Pages", type: "website", locale: en ? "en_GB" : "fr_FR" },
    twitter: { card: "summary_large_image", title: titre, description: apercu.description },
  };
}

export default async function PagePartage(props: { params: Promise<{ jeton: string }> }) {
  const params = await props.params;
  const a = await lireArtefact(params.jeton);
  if (!a) notFound();
  const jar = await cookies();
  // Langue de l'habillage : choix du lecteur, réglage de l'auteur, puis la page (lot anglais 1).
  const langue = await langueDuLecteur(a, choixDuCookie(jar));
  const t = textes(langue);
  const date = dateLisible(a.createdAt, langue);
  // Le lien affiche la DERNIÈRE version de la page : on le dit, sinon le
  // destinataire qui l'a déjà lue croirait relire le même document.
  const maj =
    a.misAJourLe && Date.parse(a.misAJourLe) > Date.parse(a.createdAt)
      ? dateLisible(a.misAJourLe, langue) === date
        ? ` · ${t.misAJourA(heureLisible(a.misAJourLe, langue))}`
        : ` · ${t.misAJourLe(dateLisible(a.misAJourLe, langue))}`
      : "";
  const assistant = a.assistant && !!a.ownerId;
  // Page protégée : sans cookie d'accès valide, l'écran du code — et rien
  // du document (ni cadre, ni titre au-delà du bandeau).
  const decision = await decisionAcces(a, jar.get(nomCookie(a.jeton))?.value);
  if (decision !== "ouvert")
    return (
      <div className={styles.page} lang={langue}>
        <header className={styles.bandeau}>
          <span className={styles.titre}>{a.titre}</span>
          <span className={styles.meta}>{t.lienPrive}</span>
          <ChoixLangue langue={langue} libelle={t.choisirLangue} />
        </header>
        <EcranCode jeton={a.jeton} masque={masquerEmail(a.destinataire)} etat={decision} langue={langue} />
      </div>
    );

  const protegee = await protectionActive(a.pageId).catch(() => false);
  // Questions suggérées choisies par l'auteur ; sans choix (ou sans migration 026), celles par défaut.
  const choisies = assistant ? await suggestionsDeLaPage(a.pageId).catch(() => null) : null;
  const amorces = choisies ? choisies.map((s) => s.texte) : amorcesParDefaut(a.format === "svg", langue);
  // Bouton d'engagement : sans migration 031 (ou en erreur), aucun bouton.
  const reglage = await engagementDeLaPage(a.pageId).catch(() => null);
  const engagement = reglage?.actif ? { intitule: reglage.intitule, mot: reglage.mot } : null;
  const invites = await groupeDuLien(a.jeton).catch(() => null);
  const groupe = invites ? { nom: a.destinataire, invites, repondus: engagement ? await invitesAyantRepondu(a.jeton).catch(() => []) : [] } : null;
  const signalements = await signalementsActifs(a.pageId).catch(() => false);
  const dejaRepondu = engagement && !groupe ? !!(await reponseDuLien(a.jeton).catch(() => null)) : false;
  return (
    <VuePartage
      jeton={a.jeton}
      titre={a.titre}
      assistant={assistant}
      chatIntegre={utiliseChatIntegre(a.contenu)}
      amorces={amorces}
      bandeau={
        <>
          <span className={styles.titre}>{a.titre}</span>
          <span className={styles.meta}>
            {t.pour(a.destinataire)} · {date}
            {maj}
          </span>
        </>
      }
      auteur={a.ownerId ? await nomAuteur(a.ownerId) : null}
      protegee={protegee}
      engagement={engagement}
      destinataire={a.destinataire}
      dejaRepondu={dejaRepondu}
      groupe={groupe}
      langue={langue}
      signalements={signalements}
    />
  );
}
