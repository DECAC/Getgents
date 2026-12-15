"use client";

import { useCallback, useEffect, useState } from "react";
import type { PublicationPage } from "@/lib/pagePublique";
import styles from "./pages.module.css";

/**
 * « Page publique » (onglet Page de la fiche) : publier la page à
 * `/p/<adresse>`, ouverte à tous et lisible par les moteurs, ou la dépublier
 * TOUT DE SUITE. Coupée par défaut ; l'éditeur nommé, la relecture et les
 * coordonnées repérées sont exigés ou montrés AVANT de publier.
 */

interface Etat {
  plateforme: boolean;
  publication: PublicationPage | null;
  versionPage: number;
  protegee: boolean;
  proposition: { adresse: string; editeur: string };
  alertes: { emails: string[]; telephones: string[] };
}

export function BlocPublication({ pageId, onMessage }: { pageId: string; onMessage: (m: string) => void }) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [migration, setMigration] = useState(false);
  const [adresse, setAdresse] = useState("");
  const [editeur, setEditeur] = useState("");
  const [relu, setRelu] = useState(false);
  const [enCours, setEnCours] = useState<"" | "publier" | "depublier" | "texte">("");
  const [erreur, setErreur] = useState("");
  // Change à chaque publication ou recalcul : l'image d'aperçu est relue.
  const [tirage, setTirage] = useState(0);
  const url = `/api/pages/${encodeURIComponent(pageId)}/publication`;

  const lire = useCallback(async () => {
    const r = await fetch(url, { credentials: "include" }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as Partial<Etat> & { migration?: boolean };
    if (d?.migration) return setMigration(true);
    if (!r?.ok || !d?.proposition) return;
    setEtat(d as Etat);
    setAdresse(d.proposition.adresse);
    setEditeur(d.proposition.editeur);
  }, [url]);
  useEffect(() => {
    void lire();
  }, [lire]);

  if (migration)
    return (
      <section className={styles.bloc}>
        <h2 className={styles.blocTitre}>Page publique</h2>
        <p className={styles.aide}>Les pages publiques ne sont pas encore installées sur ce service (migration 048).</p>
      </section>
    );
  if (!etat) return null;

  const pub = etat.publication;
  const actif = !!pub?.actif;
  const origine = typeof window === "undefined" ? "" : window.location.origin;

  const envoyer = async (methode: "PUT" | "DELETE" | "POST", corps?: unknown) => {
    setErreur("");
    setEnCours(methode === "PUT" ? "publier" : methode === "DELETE" ? "depublier" : "texte");
    try {
      const r = await fetch(url, {
        method: methode,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: corps ? JSON.stringify(corps) : undefined,
      });
      const d = (await r.json().catch(() => ({}))) as { publication?: PublicationPage; error?: string; migration?: boolean };
      if (d.migration) setMigration(true);
      if (!r.ok) throw new Error(d.error ?? "L'opération n'a pas abouti. Réessayez.");
      if (methode === "DELETE") {
        setEtat({ ...etat, publication: pub ? { ...pub, actif: false, depublieeLe: new Date().toISOString() } : null });
        setRelu(false);
        onMessage("Page dépubliée : elle n'est plus accessible.");
      } else if (d.publication) {
        setEtat({ ...etat, publication: d.publication });
        setTirage((n) => n + 1);
        onMessage(methode === "PUT" ? "Page publiée." : "Texte de la page recalculé.");
      }
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours("");
    }
  };

  const coordonnees = [...etat.alertes.emails, ...etat.alertes.telephones];
  const textePerime = actif && pub?.versionTexte !== etat.versionPage;

  return (
    <section className={styles.bloc} aria-label="Page publique">
      <h2 className={styles.blocTitre}>Page publique</h2>

      {actif && pub ? (
        <>
          <p className={styles.aide}>
            <span className={styles.ok}>Publiée</span> à{" "}
            <a className={styles.lienBleu} href={`/p/${pub.adresse}`} target="_blank" rel="noopener">
              {origine.replace(/^https?:\/\//, "")}/p/{pub.adresse}
            </a>
            , ouverte à tous et lisible par les moteurs de recherche. Éditeur affiché : <b>{pub.editeur}</b>.
          </p>
          <p className={styles.aide}>
            {pub.texteRendu
              ? "Les moteurs lisent le texte affiché par la page."
              : "Les moteurs ne lisent que le texte écrit dans le code : le rendu de la page n'a pas pu être lu."}
            {textePerime && " Ce texte date d'une version précédente ; il est recalculé dans l'heure."}
          </p>
          <div className={styles.ligne}>
            <button type="button" className={styles.principal} disabled={!!enCours} onClick={() => void envoyer("DELETE")}>
              {enCours === "depublier" ? "Dépublication…" : "Dépublier maintenant"}
            </button>
            <button type="button" className={styles.secondairePetit} disabled={!!enCours} onClick={() => void envoyer("POST")}>
              {enCours === "texte" ? "Lecture de la page…" : "Recalculer le texte et l'image"}
            </button>
          </div>
          <p className={styles.aide}>
            Image montrée quand l&apos;adresse est partagée (WhatsApp, LinkedIn…). Elle reprend l&apos;élément que la page marque de{" "}
            <code>data-getgents-apercu</code> (une carte, un graphique), sinon le haut de la page.
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.imageApercuPublic}
            src={`/api/public/${pub.adresse}/image?v=${etat.versionPage}&t=${tirage}`}
            alt="Image d'aperçu de l'adresse publique"
            width={600}
            height={315}
          />
          {!etat.plateforme && (
            <p className={styles.alerteBloc}>Les pages publiques sont coupées sur Getgents : cette page n&apos;est servie à personne en ce moment.</p>
          )}
        </>
      ) : !etat.plateforme ? (
        <p className={styles.aide}>Les pages publiques ne sont pas ouvertes sur Getgents pour l&apos;instant.</p>
      ) : etat.protegee ? (
        <p className={styles.aide}>Cette page est protégée par code : elle ne peut pas être publique. Coupez la protection (onglet Partager) pour la publier.</p>
      ) : (
        <>
          <p className={styles.aide}>
            Coupée. Publiée, la page est ouverte à TOUS à une adresse fixe, sans lien privé, et les moteurs de recherche peuvent l&apos;indexer.
            Vos liens privés continuent de marcher. Dépublier vaut tout de suite, mais une page vue par un moteur ou archivée peut rester un
            temps dans leurs copies.
            {pub && !pub.actif && " Elle a déjà été publiée : son adresse vous reste réservée tant que vous ne la changez pas."}
          </p>
          <label className={styles.champLibelle} htmlFor={`adresse-${pageId}`}>
            Adresse
          </label>
          <div className={styles.ligne}>
            <span className={styles.meta}>{origine.replace(/^https?:\/\//, "")}/p/</span>
            <input
              id={`adresse-${pageId}`}
              className={styles.champ}
              value={adresse}
              maxLength={48}
              onChange={(e) => setAdresse(e.target.value.toLowerCase())}
            />
          </div>
          <label className={styles.champLibelle} htmlFor={`editeur-${pageId}`} style={{ marginTop: 10 }}>
            Éditeur de la page (affiché sur la page)
          </label>
          <input id={`editeur-${pageId}`} className={styles.champ} style={{ width: "100%" }} value={editeur} maxLength={120} onChange={(e) => setEditeur(e.target.value)} />
          <p className={styles.aide}>
            Votre nom, un pseudonyme ou une organisation : la personne qui répond du contenu. Getgents n&apos;en est que l&apos;hébergeur.
          </p>
          {coordonnees.length > 0 && (
            <p className={styles.alerteBloc}>
              Coordonnées écrites dans la page, qui deviendront publiques : {coordonnees.join(", ")}. Retirez-les si elles ne doivent pas l&apos;être.
            </p>
          )}
          <label className={styles.caseRelu}>
            <input type="checkbox" checked={relu} onChange={(e) => setRelu(e.target.checked)} />
            <span>J&apos;ai relu la page : elle ne contient rien de privé, et j&apos;en assume la publication.</span>
          </label>
          <div className={styles.ligne} style={{ marginTop: 10 }}>
            <button
              type="button"
              className={styles.principal}
              disabled={!relu || !adresse || editeur.trim().length < 2 || !!enCours}
              onClick={() => void envoyer("PUT", { adresse, editeur, relu })}
            >
              {enCours === "publier" ? "Publication… (lecture de la page)" : "Publier la page"}
            </button>
          </div>
        </>
      )}
      {erreur && <p className={styles.alerteBloc}>{erreur}</p>}
    </section>
  );
}
