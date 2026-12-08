"use client";

import { useEffect, useRef, useState } from "react";
import { FORMATS_INSTRUCTIONS, INSTRUCTIONS_MAX, texteImporte } from "@/lib/instructionsPage";
import styles from "./pages.module.css";

interface Instructions {
  texte: string;
  source: string | null;
  updatedAt: string;
}

/**
 * Instructions de l'assistant d'une page (08/12) : un texte, écrit ou tiré
 * d'un fichier (PDF, Word, texte — converti DANS le navigateur, seul le
 * texte part), lu par l'assistant avec la page pour tous les destinataires.
 * Jamais montré au lecteur. On relit avant d'enregistrer : un CV importé
 * peut porter plus qu'on ne veut confier.
 */
export function InstructionsAssistant({ pageId, onMessage }: { pageId: string; onMessage: (m: string) => void }) {
  const [enregistrees, setEnregistrees] = useState<Instructions | null>(null);
  const [texte, setTexte] = useState("");
  const [source, setSource] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);
  const [indisponible, setIndisponible] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<"import" | "enregistrer" | null>(null);
  const [alerte, setAlerte] = useState<string | null>(null);
  const fichier = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let actif = true;
    void (async () => {
      const r = await fetch(`/api/pages/${encodeURIComponent(pageId)}/instructions`, { credentials: "include" }).catch(() => null);
      const j = (await r?.json().catch(() => ({}))) as { instructions?: Instructions | null; error?: string } | undefined;
      if (!actif) return;
      if (r?.ok) {
        setEnregistrees(j?.instructions ?? null);
        setTexte(j?.instructions?.texte ?? "");
        setSource(j?.instructions?.source ?? null);
      } else setIndisponible(j?.error || "Les instructions n'ont pas pu être chargées.");
      setCharge(true);
    })();
    return () => {
      actif = false;
    };
  }, [pageId]);

  async function importer(f: File) {
    setEnCours("import");
    setAlerte(null);
    try {
      const { extractDocumentText } = await import("@/lib/extractDocumentText");
      const doc = await extractDocumentText(f);
      // Un texte déjà là n'est pas écrasé : le fichier s'ajoute à la suite, on retouche ensuite.
      const base = texte.trim();
      const { texte: nouveau, coupe } = texteImporte(base ? `${base}\n\n--- ${doc.name} ---\n${doc.text}` : doc.text);
      setTexte(nouveau);
      setSource(doc.name);
      setAlerte(
        coupe || doc.truncated
          ? `Le texte dépasse ${INSTRUCTIONS_MAX.toLocaleString("fr-FR")} caractères : la fin a été coupée. Gardez l'essentiel, puis enregistrez.`
          : `« ${doc.name} » importé : relisez, retirez ce que vous ne voulez pas confier à l'assistant, puis enregistrez.`
      );
    } catch (e) {
      setAlerte((e as Error).message || "Ce fichier n'a pas pu être lu.");
    } finally {
      setEnCours(null);
      if (fichier.current) fichier.current.value = "";
    }
  }

  async function enregistrer(valeur: string, message: string) {
    setEnCours("enregistrer");
    const r = await fetch(`/api/pages/${encodeURIComponent(pageId)}/instructions`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texte: valeur, source: valeur.trim() ? source : null }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => ({}))) as { instructions?: Instructions | null; error?: string } | undefined;
    setEnCours(null);
    if (!r?.ok) return onMessage(j?.error || "L'enregistrement a échoué. Réessayez.");
    setEnregistrees(j?.instructions ?? null);
    setTexte(j?.instructions?.texte ?? "");
    setSource(j?.instructions?.source ?? null);
    setAlerte(null);
    onMessage(message);
  }

  const modifie = texte.trim() !== (enregistrees?.texte ?? "");
  const trop = texte.length > INSTRUCTIONS_MAX;

  return (
    <section className={styles.bloc} aria-label="Instructions de l'assistant">
      <h2 className={styles.blocTitre}>
        Instructions de l&apos;assistant <small>lues avec la page, invisibles pour vos lecteurs</small>
      </h2>
      {!charge ? (
        <p className={styles.aide}>Chargement…</p>
      ) : indisponible ? (
        <p className={styles.aide}>{indisponible}</p>
      ) : (
        <>
          <p className={styles.aide}>
            Dites-lui comment répondre (ton, sujets à éviter, à qui renvoyer) et donnez-lui ce qu&apos;il doit savoir en plus de la page : un CV complet, une
            FAQ, vos conditions. Ses règles restent les mêmes : il n&apos;invente rien et ne répond pas hors sujet.
          </p>
          <textarea
            className={styles.instructionsTexte}
            value={texte}
            rows={10}
            placeholder={"Exemples :\n– Ne parle jamais de salaire : propose plutôt un appel.\n– Mon préavis est de trois mois.\n– Réponds en trois phrases au plus."}
            onChange={(e) => setTexte(e.target.value)}
            aria-label="Instructions de l'assistant"
          />
          <div className={styles.instructionsPied}>
            <span data-trop={trop ? "oui" : "non"}>
              {texte.length.toLocaleString("fr-FR")} / {INSTRUCTIONS_MAX.toLocaleString("fr-FR")} caractères
              {source && texte.trim() ? ` · importé de « ${source} »` : ""}
            </span>
            <span className={styles.instructionsActions}>
              <input
                ref={fichier}
                type="file"
                accept={FORMATS_INSTRUCTIONS}
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importer(f);
                }}
              />
              <button type="button" className={styles.secondaire} disabled={!!enCours} onClick={() => fichier.current?.click()}>
                {enCours === "import" ? "Lecture du fichier…" : "Importer un fichier"}
              </button>
              {enregistrees && (
                <button
                  type="button"
                  className={styles.secondaire}
                  disabled={!!enCours}
                  onClick={() => {
                    if (window.confirm("Retirer les instructions ? L'assistant ne les lira plus.")) void enregistrer("", "Instructions retirées.");
                  }}
                >
                  Retirer
                </button>
              )}
              <button
                type="button"
                className={styles.principal}
                disabled={!!enCours || !modifie || trop}
                onClick={() => void enregistrer(texte, texte.trim() ? "Instructions enregistrées : l'assistant les suit dès la prochaine question." : "Instructions retirées.")}
              >
                {enCours === "enregistrer" ? "Enregistrement…" : "Enregistrer"}
              </button>
            </span>
          </div>
          {alerte && <p className={styles.precisionPortee}>{alerte}</p>}
          <p className={styles.aide}>
            Formats : PDF, Word (.docx), texte (.txt, .md). Le fichier est lu dans votre navigateur ; seul le texte est gardé. Un PDF scanné (image) ne
            donne rien.
          </p>
        </>
      )}
    </section>
  );
}
