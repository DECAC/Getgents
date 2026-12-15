"use client";

import { useCallback, useEffect, useState } from "react";
import { LIBELLE_STATUT, type Signalement, type StatutSignalement } from "@/lib/signalements";
import styles from "./pages.module.css";

/**
 * Signalements des lecteurs (15/12) : la page dessine son propre formulaire et
 * appelle `window.getgents.signaler`. Deux morceaux dans la fiche :
 * - `BlocSignalements` (onglet Page) : l'interrupteur, et comment brancher le formulaire ;
 * - `ListeSignalements` (onglet Activité) : les signalements reçus, à retenir ou écarter.
 */

interface Etat {
  actif: boolean;
  signalements: Signalement[];
  migration: boolean;
}

function useSignalements(pageId: string, marquerVus: boolean, actualiser: number) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const lire = useCallback(async () => {
    const r = await fetch(`/api/pages/${encodeURIComponent(pageId)}/signalements${marquerVus ? "?vus=1" : ""}`, { credentials: "include" }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { actif?: boolean; signalements?: Signalement[]; migration?: boolean } | undefined;
    setEtat({ actif: !!d?.actif, signalements: d?.signalements ?? [], migration: !!d?.migration });
  }, [pageId, marquerVus]);
  useEffect(() => {
    void lire();
  }, [lire, actualiser]);
  return { etat, setEtat, lire };
}

const EXEMPLE = `await window.getgents.signaler({
  titre: "…",        // 150 caractères au plus
  description: "…",  // 2 000 caractères au plus
  source: "https://…" // facultatif
});`;

export function BlocSignalements({ pageId, onMessage }: { pageId: string; onMessage: (m: string) => void }) {
  const { etat, setEtat } = useSignalements(pageId, false, 0);
  const [enCours, setEnCours] = useState(false);
  if (!etat) return null;

  const basculer = async () => {
    setEnCours(true);
    try {
      const r = await fetch(`/api/pages/${encodeURIComponent(pageId)}/signalements`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actif: !etat.actif }),
      });
      const d = (await r.json().catch(() => ({}))) as { actif?: boolean; error?: string; migration?: boolean };
      if (d.migration) setEtat({ ...etat, migration: true });
      if (!r.ok || typeof d.actif !== "boolean") throw new Error(d.error ?? "Le réglage n'a pas pu être enregistré.");
      setEtat({ ...etat, actif: d.actif });
      onMessage(d.actif ? "Signalements activés." : "Signalements coupés.");
    } catch (e) {
      onMessage((e as Error).message);
    } finally {
      setEnCours(false);
    }
  };

  return (
    <section className={styles.bloc}>
      <h2 className={styles.blocTitre}>Signalements des lecteurs</h2>
      {etat.migration ? (
        <p className={styles.aide}>Les signalements ne sont pas encore installés sur ce service (migration 047).</p>
      ) : (
        <>
          <label className={styles.interrupteur}>
            <span>
              <b>{etat.actif ? "Activés : vos lecteurs peuvent vous signaler une information" : "Désactivés"}</b>
              Le formulaire est celui de la page, à son style. Chaque envoi (titre, description, source) vous parvient par e-mail et dans
              l&apos;onglet Activité, sans le nom du lecteur. Plusieurs envois par lien, 5 par heure et par lecteur, 100 par jour.
            </span>
            <input type="checkbox" role="switch" checked={etat.actif} disabled={enCours} onChange={() => void basculer()} />
          </label>
          <p className={styles.aide}>Le code de la page envoie un signalement ainsi (demandez-le à votre IA) :</p>
          <pre className={styles.signalementCode}>{EXEMPLE}</pre>
          <p className={styles.aide}>Le formulaire ne marche que depuis un lien de la page, pas dans cet aperçu.</p>
        </>
      )}
    </section>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ListeSignalements({
  pageId,
  visible,
  actualiser,
  onMessage,
}: {
  pageId: string;
  visible: boolean;
  actualiser: number;
  onMessage: (m: string) => void;
}) {
  const { etat, setEtat } = useSignalements(pageId, visible, actualiser);
  const [filtre, setFiltre] = useState<"nouveau" | "tous">("nouveau");
  if (!etat || etat.migration || (!etat.actif && etat.signalements.length === 0)) return null;

  const nouveaux = etat.signalements.filter((s) => s.statut === "nouveau");
  const liste = filtre === "nouveau" ? nouveaux : etat.signalements;

  const classer = async (s: Signalement, statut: StatutSignalement) => {
    const r = await fetch(`/api/pages/${encodeURIComponent(pageId)}/signalements`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signalement: s.id, statut }),
    }).catch(() => null);
    if (!r?.ok) return onMessage("Le classement n'a pas pu être enregistré. Réessayez.");
    setEtat({ ...etat, signalements: etat.signalements.map((x) => (x.id === s.id ? { ...x, statut } : x)) });
  };

  return (
    <section className={styles.bloc} aria-label="Signalements des lecteurs">
      <h2 className={styles.blocTitre}>
        Signalements des lecteurs · {etat.signalements.length}
        <span className={styles.chips}>
          <button type="button" className={styles.chipChoix} aria-pressed={filtre === "nouveau"} onClick={() => setFiltre("nouveau")}>
            Nouveaux ({nouveaux.length})
          </button>
          <button type="button" className={styles.chipChoix} aria-pressed={filtre === "tous"} onClick={() => setFiltre("tous")}>
            Tous ({etat.signalements.length})
          </button>
        </span>
      </h2>
      {liste.length === 0 ? (
        <p className={styles.aide}>{filtre === "nouveau" ? "Aucun signalement à traiter." : "Aucun signalement pour l'instant."}</p>
      ) : (
        <ul className={styles.signalements}>
          {liste.map((s) => (
            <li key={s.id} className={styles.signalement} data-statut={s.statut}>
              <div className={styles.signalementTete}>
                <b>{s.titre}</b>
                <small>
                  {date(s.createdAt)}
                  {s.statut !== "nouveau" && ` · ${LIBELLE_STATUT[s.statut]}`}
                  {!s.vueAt && " · non lu"}
                </small>
              </div>
              <p className={styles.signalementTexte}>{s.description}</p>
              <p className={styles.aide}>
                Source :{" "}
                {s.source ? (
                  // Adresse donnée par un inconnu : ouverte sans référent, jamais suivie par un robot.
                  <a href={s.source} target="_blank" rel="noopener noreferrer nofollow ugc">
                    {s.source}
                  </a>
                ) : (
                  "aucune"
                )}
              </p>
              <div className={styles.chips}>
                {(["retenu", "ecarte", "nouveau"] as const)
                  .filter((st) => st !== s.statut)
                  .map((st) => (
                    <button key={st} type="button" className={styles.chipChoix} onClick={() => void classer(s, st)}>
                      {st === "retenu" ? "Retenir" : st === "ecarte" ? "Écarter" : "Remettre à traiter"}
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
