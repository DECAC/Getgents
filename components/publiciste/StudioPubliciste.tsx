"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./StudioPubliciste.module.css";
import { useEspace } from "@/lib/context/EspaceContext";
import { SafeHTML } from "@/components/shared/SafeHTML";
import { apiFetchInit } from "@/lib/apiFetch";
import { ListeProjets } from "./ListeProjets";
import { EtapeDirection } from "./EtapeDirection";
import { EtapeVoix } from "./EtapeVoix";
import { EtapeStoryboard } from "./EtapeStoryboard";
import { EtapeProduction } from "./EtapeProduction";
import { lignesManquantes } from "./lignesVoix";
import { coutCroquis, dureeTotale, dureeVisee, sceneModifiee } from "@/lib/publicisteStoryboard";
import { devisProduction, devisVideo, dureePlan, planPret, prixPlan, qualitesPlans, suggererSoignes, PRIX_SECONDE_VIDEO, type QualitePlan } from "@/lib/publicisteProduction";
import { ETAPES_DIRECTION, MA_VOIX, POLICES, VOIX_GEMINI, JEUX_VOIX, coutDirection, type EtapeDirection as IdEtapeDirection } from "@/lib/publicisteDirection";
import {
  ETAPES_PUBLICISTE,
  ETAT_VIDE,
  filDuProjet,
  FICHE_VIDE,
  RUBRIQUES_FOND,
  RUBRIQUES_FORME,
  LIVRABLES,
  contexteLivrable,
  nomLivrable,
  premiereQuestion,
  remplissage,
  type Livrable,
  type EtapePubliciste,
  type EtatProjet,
  type FichePubliciste,
} from "@/lib/publiciste";

/**
 * Le gent « Le Publiciste », CONFORME À LA MAQUETTE
 * (`mockups/recit/publiciste/index.html`, décision de l'éditeur du 27/11) :
 * barre des huit étapes, bulles du Publiciste, pied « Retour / Suivant ».
 *
 * Lot 1 : l'entretien est une VRAIE conversation avec le gent (même moteur
 * que les autres gents) ; la fiche « Ce que j'en retiens » se remplit de la
 * fiche que le gent recopie à chaque réponse ; le projet est enregistré côté
 * serveur (migration 040). Les étapes de direction artistique ont leur place
 * et leur bulle ; leurs générations arrivent aux lots suivants, et l'écran le
 * dit au lieu de faire semblant.
 */

type Statut = "chargement" | "pret" | "local" | "non_installe" | "erreur";

/** Première question, posée par l'écran (comme dans la maquette) : la consigne la connaît. */

/** Un projet enregistré (auteur connecté), ou en mémoire seulement (aperçu du créateur : `projetId` nul). */
function useProjet(projetId: string | null, auRevoir: () => void) {
  const persister = !!projetId;
  const [etat, setEtat] = useState<EtatProjet>(ETAT_VIDE);
  const [statut, setStatut] = useState<Statut>(persister ? "chargement" : "local");
  const [message, setMessage] = useState<string | null>(null);
  const version = useRef(0);
  const minuteur = useRef<number | null>(null);
  const aEcrire = useRef<EtatProjet | null>(null);
  // Rien ne s'écrit avant la PREMIÈRE lecture : au rechargement, la fiche du fil
  // passait dans l'état vide et partait au serveur — un projet entier écrasé
  // par « brief en cours, rien de choisi » (vu au lot 3).
  const charge = useRef(!persister);
  const adresse = projetId ? `/api/publiciste/projets/${encodeURIComponent(projetId)}` : "";
  // Dans une référence : la fonction change à chaque rendu du parent, et `lire`
  // en dépendait — le projet était RELU à chaque rendu, ce qui pouvait écraser
  // une modification pas encore enregistrée (vu au lot 3 : 37 lectures).
  const auRevoirRef = useRef(auRevoir);
  useEffect(() => {
    auRevoirRef.current = auRevoir;
  });

  const lire = useCallback(async () => {
    try {
      const r = await fetch(adresse, apiFetchInit());
      const j = await r.json().catch(() => null);
      if (r.status === 404) return auRevoirRef.current();
      if (!r.ok) {
        setStatut(j?.error === "non_installe" ? "non_installe" : "erreur");
        setMessage(j?.message ?? `Lecture du projet impossible (réf. ${r.status}).`);
        return;
      }
      version.current = j.version ?? 1;
      // Ce qui attendait d'être écrit portait un état ANTÉRIEUR à cette lecture : jeté.
      if (minuteur.current) window.clearTimeout(minuteur.current);
      minuteur.current = null;
      aEcrire.current = null;
      charge.current = true;
      setEtat({ ...ETAT_VIDE, ...j.etat, fiche: { ...FICHE_VIDE, ...j.etat?.fiche } });
      setStatut("pret");
    } catch {
      setStatut("erreur");
      setMessage("Lecture du projet impossible (réseau).");
    }
  }, [adresse]);

  useEffect(() => {
    if (persister) lire();
  }, [persister, lire]);

  // Une écriture à la fois : la suivante part avec la version rendue par la
  // précédente. Deux écritures en vol présentaient la MÊME version — la seconde
  // tombait en 409, le projet était relu dans l'état de la première, et le
  // dernier changement (un croquis payé, par exemple) était perdu (vu au test).
  const enVol = useRef(false);
  const ecrire = useCallback(async (): Promise<void> => {
    if (enVol.current) return;
    const e = aEcrire.current;
    if (!e) return;
    aEcrire.current = null;
    enVol.current = true;
    try {
      const r = await fetch(adresse, apiFetchInit({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etat: e, version: version.current }) }));
      const j = await r.json().catch(() => null);
      if (r.status === 409) {
        setMessage(j?.message ?? "Le projet a changé dans un autre onglet : il a été relu.");
        await lire();
        return;
      }
      if (r.status === 404) return auRevoirRef.current();
      if (!r.ok) {
        setStatut(j?.error === "non_installe" ? "non_installe" : "erreur");
        setMessage(j?.message ?? `Enregistrement impossible (réf. ${r.status}).`);
        return;
      }
      version.current = j.version;
      setMessage(null);
    } catch {
      setMessage("Enregistrement impossible (réseau). Il sera retenté au prochain changement.");
    } finally {
      enVol.current = false;
      // Ce qui a changé pendant l'écriture part maintenant, sur la version à jour.
      if (aEcrire.current && !minuteur.current) void ecrire();
    }
  }, [adresse, lire]);

  const modifier = useCallback(
    (f: (e: EtatProjet) => EtatProjet) => {
      setEtat((prev) => {
        const suivant = f(prev);
        if (persister && charge.current && suivant !== prev) {
          aEcrire.current = suivant;
          if (minuteur.current) window.clearTimeout(minuteur.current);
          minuteur.current = window.setTimeout(() => {
            minuteur.current = null;
            void ecrire();
          }, 700);
        }
        return suivant;
      });
    },
    [persister, ecrire]
  );
  // En quittant le projet, l'écriture en attente part tout de suite.
  useEffect(
    () => () => {
      if (minuteur.current) {
        window.clearTimeout(minuteur.current);
        void ecrire();
      }
    },
    [ecrire]
  );
  return { etat, modifier, statut, message };
}

/** Le studio défile lui-même (html et body ne défilent pas) : remonter = faire défiler son conteneur. */
function remonter() {
  document.querySelector("[data-defilement-studio]")?.scrollTo(0, 0);
}

/** Le projet ouvert se lit dans l'adresse (`?projet=…`) : un lien, un rechargement, le bouton Retour le retrouvent. */
function projetDeLAdresse(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("projet");
}

export function StudioPubliciste({ apercuDe, personnelDe, token }: { apercuDe?: string; personnelDe?: string; token?: string }) {
  // L'auteur dans son espace a PLUSIEURS projets (« Vos projets », migration 041) ;
  // l'aperçu du créateur n'en a qu'un, en mémoire ; un visiteur n'y a pas accès.
  const multiProjets = !!personnelDe && !token;
  const [projetId, setProjetId] = useState<string | null>(null);
  const [adresseLue, setAdresseLue] = useState(false);
  useEffect(() => {
    setProjetId(projetDeLAdresse());
    setAdresseLue(true);
    const suivre = () => setProjetId(projetDeLAdresse());
    window.addEventListener("popstate", suivre);
    return () => window.removeEventListener("popstate", suivre);
  }, []);
  const ouvrirProjet = useCallback((id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set("projet", id);
    else u.searchParams.delete("projet");
    window.history.pushState(window.history.state, "", u);
    setProjetId(id);
    remonter();
  }, []);

  if (token) {
    return (
      <div className={styles.studio} data-defilement-studio="">
        <main className={styles.main}>
          <div className={styles.intro}>
            <h2 className={styles.titre}>Le Publiciste</h2>
            <p className={styles.sous}>Ce gent n&apos;est pas encore ouvert aux visiteurs.</p>
          </div>
        </main>
      </div>
    );
  }
  if (multiProjets && !adresseLue) return <div className={styles.studio} />;
  if (multiProjets && !projetId) return <ListeProjets gentId={personnelDe!} ouvrir={ouvrirProjet} />;
  return <Projet key={projetId ?? "apercu"} projetId={multiProjets ? projetId : null} apercuDe={apercuDe} retourListe={multiProjets ? () => ouvrirProjet(null) : undefined} />;
}

function Projet({ projetId, apercuDe, retourListe }: { projetId: string | null; apercuDe?: string; retourListe?: () => void }) {
  const { activeConversation, sendMessage, isThinking, thinkingStatus, stopGeneration, ouvrirFil } = useEspace();
  const auRevoir = useCallback(() => retourListe?.(), [retourListe]);
  const { etat, modifier, statut, message } = useProjet(projetId, auRevoir);

  // Chaque projet a SON fil d'entretien dans l'espace du gent.
  const fil = projetId ? filDuProjet(projetId) : null;
  useEffect(() => {
    if (fil) ouvrirFil(fil);
  }, [fil, ouvrirFil]);
  const filPret = !fil || activeConversation.id === fil;

  // La fiche la plus récente que porte la conversation : elle fait foi, et
  // passe dans le projet enregistré (l'aperçu, lui, repart d'un fil vierge).
  const ficheDuFil = useMemo(() => {
    // Tant que le fil du projet n'est pas ouvert, celui affiché est un AUTRE :
    // sa fiche ne doit jamais passer dans ce projet.
    if (!filPret) return null;
    const msgs = activeConversation.messages;
    for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].fichePubliciste) return msgs[i].fichePubliciste!;
    return null;
  }, [activeConversation.messages, filPret]);
  useEffect(() => {
    if (ficheDuFil && JSON.stringify(ficheDuFil) !== JSON.stringify(etat.fiche)) modifier((e) => ({ ...e, fiche: ficheDuFil }));
  }, [ficheDuFil, etat.fiche, modifier]);
  const fiche: FichePubliciste = ficheDuFil ?? etat.fiche;

  // Étape 0 (maquette livrables.html) : sur un projet NEUF, le livrable se choisit en cartes avant le brief.
  // Un projet d'avant le 30/11 (brief commencé, aucun livrable) est un film en images animées.
  const [choixLivrable, setChoixLivrable] = useState(false);
  const filVide = !(filPret ? activeConversation.messages : []).some((m) => m.role === "user");
  const cartesAuDebut = statut !== "chargement" && etat.etape === "entretien" && etat.livrable === undefined && filVide;
  const livrable: Livrable | undefined = etat.livrable ?? (cartesAuDebut ? undefined : "film-images");
  const choisirLivrable = (l: Livrable) => {
    modifier((e) => ({ ...e, livrable: l }));
    setChoixLivrable(false);
    remonter();
  };

  const aller = (id: EtapePubliciste) => {
    modifier((e) => (e.etape === id ? e : { ...e, etape: id }));
    remonter();
  };
  const index = ETAPES_PUBLICISTE.findIndex((e) => e.id === etat.etape);
  const fait = (id: EtapePubliciste) =>
    id === "entretien"
      ? fiche.pret || etat.etape !== "entretien"
      : id === "recap"
        ? !!etat.valide
        : id === "production"
          ? false
          : id === "storyboard"
          ? !!etat.storyboard && (etat.etape === "recap" || !!etat.valide)
          : !!etat.choix[id as keyof EtatProjet["choix"]];

  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [etat.etape]);

  const sousTitreProjet =
    fiche.projet || fiche.marque
      ? `Projet « ${fiche.projet || fiche.marque} »${fiche.marque && fiche.projet && fiche.marque !== fiche.projet ? ` · ${fiche.marque}` : ""}`
      : "Nouveau projet";
  const nomChoisi = (e: string) => {
    const id = etat.choix[e as keyof EtatProjet["choix"]];
    if (!id) return null;
    if (e === "visuel") return etat.direction?.visuel?.visuel?.find((p) => p.id === id)?.nom ?? null;
    if (e === "typo") return etat.direction?.typo?.typo?.find((p) => p.id === id)?.nom ?? POLICES.find((p) => p.id === id)?.nom ?? null;
    if (e === "couleurs") return etat.direction?.couleurs?.couleurs?.find((p) => p.id === id)?.nom ?? null;
    if (e === "musique") return etat.direction?.musique?.musique?.find((p) => p.id === id)?.nom ?? null;
    if (e === "voix") return id === MA_VOIX ? "Votre voix" : (VOIX_GEMINI.find((v) => v.id === id)?.nom ?? null);
    return id;
  };
  const LIBELLES_PIED: Record<string, string> = { visuel: "Style", typo: "Typographie", couleurs: "Couleurs", musique: "Musique", voix: "Voix" };
  const etatPied =
    etat.etape === "entretien"
      ? "Fond et forme, avant de produire"
      : etat.etape === "recap"
        ? etat.valide
          ? "Direction validée"
          : ""
        : etat.etape === "production"
          ? etat.production
            ? livrable === "film-video"
              ? `${(etat.storyboard?.scenes ?? []).filter((s) => planPret(etat.production!, s.id) || etat.production!.figes?.includes(s.id)).length} plan(s) sur ${etat.storyboard?.scenes.length ?? 0}`
              : `${Object.values(etat.production.images).filter((i) => i.fichier).length} image(s) sur ${etat.storyboard?.scenes.length ?? 0}`
            : ""
          : etat.etape === "storyboard"
          ? etat.storyboard
            ? `${etat.storyboard.scenes.length} scènes · ${dureeTotale(etat.storyboard.scenes)} s`
            : "Pas encore écrit"
          : nomChoisi(etat.etape)
          ? `${LIBELLES_PIED[etat.etape] ?? "Choix"} : ${nomChoisi(etat.etape)}`
          : "Pas encore choisi";

  return (
    <div className={styles.studio} data-defilement-studio="">
      {apercuDe && (
        <div className={styles.bandeau} role="note">
          <span>
            <b>Aperçu</b> — rien n&apos;est enregistré ici. Le projet de l&apos;auteur vit dans son espace.
          </span>
          <a href={`/builder/${encodeURIComponent(apercuDe)}`}>Retour au studio</a>
        </div>
      )}
      <header className={styles.barre}>
        <div className={styles.barreIn}>
          <div className={styles.ident}>
            {retourListe && (
              <button type="button" className={styles.retour} onClick={retourListe} title="Vos projets" aria-label="Retour à vos projets">
                ‹
              </button>
            )}
            <span className={styles.avatar} aria-hidden="true">
              P
            </span>
            <span className={styles.identTexte}>
              <b>Le Publiciste</b>
              <small>{sousTitreProjet}</small>
            </span>
            <span className={styles.cout} title="Coût du projet déjà engagé (direction artistique et production), hors voix (facturation Google et Mistral non relevée)">
              <span className={styles.coutL}>{etat.production ? "Projet" : "Direction artistique"}</span>
              <b>{coutTotal(etat).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $</b>
              <span>+ voix</span>
            </span>
          </div>
          <nav className={styles.etapes} aria-label="Étapes" ref={navRef}>
            {ETAPES_PUBLICISTE.map((e, i) => (
              <button
                key={e.id}
                type="button"
                className={[styles.etapeB, fait(e.id) ? styles.fait : "", e.id === "production" && !etat.valide ? styles.etapeVerrou : ""].join(" ")}
                aria-current={etat.etape === e.id ? "step" : undefined}
                disabled={e.id === "production" && !etat.valide}
                title={e.id === "production" && !etat.valide ? "Après « Valider et lancer la production »" : undefined}
                onClick={() => aller(e.id)}
              >
                <span className={styles.n}>{fait(e.id) && etat.etape !== e.id ? "✓" : String(i)}</span>
                {e.nom}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className={styles.main}>
        {(statut === "non_installe" || statut === "erreur" || message) && (
          <p className={statut === "non_installe" || statut === "erreur" ? styles.alerte : styles.noteBandeau} role="status">
            {message}
          </p>
        )}
        <section className={styles.vue} aria-live="polite">
          {choixLivrable || cartesAuDebut ? (
            <ChoixLivrable courant={etat.livrable} changement={!cartesAuDebut} choisir={choisirLivrable} annuler={cartesAuDebut ? undefined : () => setChoixLivrable(false)} />
          ) : etat.etape === "entretien" ? (
            <Entretien
              fiche={fiche}
              livrable={livrable}
              changerLivrable={() => setChoixLivrable(true)}
              messages={filPret ? activeConversation.messages : []}
              envoyer={(t) => sendMessage(t, `[LIVRABLE]\n${contexteLivrable(livrable)}\n[/LIVRABLE]`)}
              enCours={isThinking}
              statutReflexion={thinkingStatus}
              arreter={stopGeneration}
            />
          ) : etat.etape === "recap" ? (
            <Recap fiche={fiche} etat={etat} livrable={livrable} changerLivrable={() => setChoixLivrable(true)} aller={aller} nomChoisi={nomChoisi} modifier={modifier} projetId={projetId} />
          ) : (ETAPES_DIRECTION as readonly string[]).includes(etat.etape) ? (
            <EtapeDirection
              key={etat.etape}
              etape={etat.etape as IdEtapeDirection}
              numero={index}
              projetId={projetId}
              etat={etat}
              modifier={modifier}
              fiche={fiche}
              allerEntretien={() => aller("entretien")}
            />
          ) : etat.etape === "production" ? (
            <EtapeProduction projetId={projetId} etat={etat} modifier={modifier} fiche={fiche} coutDirection={coutDirectionSeule(etat)} />
          ) : etat.etape === "storyboard" ? (
            <EtapeStoryboard numero={index} projetId={projetId} etat={etat} modifier={modifier} fiche={fiche} allerEntretien={() => aller("entretien")} />
          ) : etat.etape === "voix" ? (
            <EtapeVoix numero={index} projetId={projetId} etat={etat} modifier={modifier} fiche={fiche} />
          ) : null}
        </section>
      </main>

      <footer className={styles.pied}>
        <div className={styles.piedIn}>
          <span className={styles.etat}>{etatPied}</span>
          <span className={styles.piedBoutons}>
            {/* Pendant le choix du livrable, ses propres boutons décident : le pied ne fait pas sauter l'étape 0. */}
            {!(choixLivrable || cartesAuDebut) && index > 0 && (
              <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={() => aller(ETAPES_PUBLICISTE[index - 1].id)}>
                Retour
              </button>
            )}
            {!(choixLivrable || cartesAuDebut) && index < ETAPES_PUBLICISTE.length - 1 && !(etat.etape === "recap" && !etat.valide) && (
              <button type="button" className={styles.bouton} onClick={() => aller(ETAPES_PUBLICISTE[index + 1].id)}>
                {index === 0 ? "Vers la direction artistique" : "Suivant"}
              </button>
            )}
          </span>
        </div>
      </footer>
    </div>
  );
}

function Entete({ n, titre, sous }: { n: number; titre: string; sous: string }) {
  return (
    <div className={styles.intro}>
      <span className={styles.mono}>{n ? `Étape ${n} sur 8` : "Avant de commencer"}</span>
      <h2 className={styles.titre}>{titre}</h2>
      <p className={styles.sous}>{sous}</p>
    </div>
  );
}

/**
 * Étape 0 (maquette livrables.html) : le livrable, en cartes, avant le brief.
 * Seuls les livrables construits sont proposés (décision du 30/11).
 */
function ChoixLivrable({ courant, changement, choisir, annuler }: { courant: Livrable | undefined; changement: boolean; choisir: (l: Livrable) => void; annuler?: () => void }) {
  const [choisi, setChoisi] = useState<Livrable>(courant && courant !== "indecis" ? courant : "film-images");
  return (
    <>
      <Entete
        n={0}
        titre="Qu'aimeriez-vous obtenir ?"
        sous="Choisissez le livrable de ce projet. Il décide des étapes qui suivent ; vous pourrez en changer pendant le brief."
      />
      <Bulle>
        <p>Un projet donne un seul livrable. Si vous hésitez, commencez le brief sans choisir : je vous proposerai celui qui sert le mieux votre histoire.</p>
      </Bulle>
      <div className={styles.livrables} role="radiogroup" aria-label="Livrables">
        {LIVRABLES.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={choisi === l.id} className={styles.livrable} onClick={() => setChoisi(l.id)}>
            {choisi === l.id && <span className={styles.badgeChoisi}>Votre choix</span>}
            {l.id === "film-video" ? (
              <span className={styles.visu}>
                <video src="/publiciste/livrable-video.mp4" poster="/publiciste/livrable-video.jpg" muted loop playsInline autoPlay aria-hidden="true" />
              </span>
            ) : (
              <span className={[styles.visu, styles.vZoom].join(" ")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/publiciste/livrable-images.jpg" alt="" />
              </span>
            )}
            <h3>{l.nom}</h3>
            <p className={styles.desc}>{l.desc}</p>
            <span className={styles.meta}>
              {l.meta.map((m) => (
                <span key={m}>{m}</span>
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className={styles.choixPied}>
        <button type="button" className={[styles.bouton, styles.corail].join(" ")} onClick={() => choisir(choisi)}>
          {changement ? "Garder ce livrable" : "Commencer le brief"}
        </button>
        <button type="button" className={styles.lien} onClick={() => choisir("indecis")}>
          Je ne sais pas encore
        </button>
        {annuler && (
          <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={annuler}>
            Annuler
          </button>
        )}
      </div>
    </>
  );
}

function Bulle({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.bulle}>
      <span className={styles.avatar} aria-hidden="true">
        P
      </span>
      <div className={styles.bulleTxt}>{children}</div>
    </div>
  );
}

function Entretien({
  fiche,
  livrable,
  changerLivrable,
  messages,
  envoyer,
  enCours,
  statutReflexion,
  arreter,
}: {
  fiche: FichePubliciste;
  messages: ReturnType<typeof useEspace>["activeConversation"]["messages"];
  envoyer: (t: string) => void;
  livrable: Livrable | undefined;
  changerLivrable: () => void;
  enCours: boolean;
  statutReflexion: string | null;
  arreter: () => void;
}) {
  const [texte, setTexte] = useState("");
  const fil = messages.filter((m) => (m.role === "user" || m.role === "agent") && (m.text?.trim() || m.role === "agent"));
  const finRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    finRef.current?.scrollIntoView({ block: "nearest" });
  }, [fil.length, enCours]);
  const envoyerTexte = () => {
    const t = texte.trim();
    if (!t || enCours) return;
    envoyer(t);
    setTexte("");
  };
  const { remplies, total } = remplissage(fiche);
  const section = (titre: string, rubriques: readonly { cle: string; libelle: string }[], valeurs: Record<string, string | undefined>, certitude?: React.ReactNode) => (
    <div className={styles.sec}>
      <div className={styles.secT}>
        <span className={styles.lab}>{titre}</span>
        {certitude}
      </div>
      <dl>
        {rubriques.map((r) => (
          <div key={r.cle}>
            <dt>{r.libelle}</dt>
            <dd className={valeurs[r.cle] ? undefined : styles.vide}>{valeurs[r.cle] || "—"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );

  return (
    <>
      <Entete n={0} titre="Le brief" sous="On parle du fond, puis de la forme. Répondez avec vos mots : le Publiciste tient la fiche à jour." />
      <div className={styles.entretien}>
        <section className={styles.filE} aria-label="Conversation avec le Publiciste">
          <div className={styles.filTete}>
            <p className={styles.note}>
              {fil.length ? `${fil.length + 1} messages` : "Le brief commence"} · {remplies} rubrique{remplies > 1 ? "s" : ""} sur {total} remplie{remplies > 1 ? "s" : ""}
            </p>
          </div>
          <div className={[styles.msg, styles.msgP].join(" ")}>
            <span className={styles.qui}>Le Publiciste</span>
            <div className={styles.corpsM}>{premiereQuestion(livrable)}</div>
          </div>
          {fil.map((m, i) => {
            const derniere = i === fil.length - 1;
            if (m.role === "agent" && !m.text?.trim()) {
              return derniere && enCours ? (
                <div key={m.id ?? i} className={[styles.msg, styles.msgP].join(" ")}>
                  <span className={styles.qui}>Le Publiciste</span>
                  <div className={[styles.corpsM, styles.ecrit].join(" ")}>{statutReflexion ?? "Le Publiciste réfléchit…"}</div>
                </div>
              ) : null;
            }
            return (
              <div key={m.id ?? i} className={[styles.msg, m.role === "user" ? styles.msgA : styles.msgP].join(" ")}>
                <span className={styles.qui}>{m.role === "user" ? "Vous" : "Le Publiciste"}</span>
                <div className={styles.corpsM}>
                  <SafeHTML html={m.text ?? ""} />
                </div>
              </div>
            );
          })}
          <div ref={finRef} />
          <div className={styles.composer}>
            <textarea
              id="entretien-reponse"
              rows={2}
              placeholder="Répondre au Publiciste…"
              value={texte}
              onChange={(e) => setTexte(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  envoyerTexte();
                }
              }}
            />
            {enCours ? (
              <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={arreter}>
                Arrêter
              </button>
            ) : (
              <button type="button" className={styles.bouton} onClick={envoyerTexte} disabled={!texte.trim()}>
                Envoyer
              </button>
            )}
          </div>
        </section>
        <aside className={styles.fiche} aria-label="Ce que le Publiciste en retient">
          <h3>Ce que j&apos;en retiens</h3>
          <div className={styles.livrableFiche}>
            <div className={styles.l1}>
              <span className={styles.lab}>Livrable</span>
              <button type="button" onClick={changerLivrable}>
                Changer
              </button>
            </div>
            {nomLivrable(livrable) ? <b>{nomLivrable(livrable)}</b> : <b style={{ color: "var(--corail-700)", fontWeight: 500 }}>À proposer par le Publiciste</b>}
            <span className={styles.note}>{nomLivrable(livrable) ? "Choisi avant le brief" : "Je vous en proposerai un à la fin du brief."}</span>
          </div>
          {section("Le fond", RUBRIQUES_FOND, fiche.fond)}
          {section(
            "La forme",
            RUBRIQUES_FORME,
            fiche.forme,
            <span className={[styles.certitude, fiche.formeDecidee ? styles.ok : ""].join(" ")}>{fiche.formeDecidee ? "Décidée" : "Pressentie"}</span>
          )}
          <p className={styles.piedF}>
            {fiche.pret
              ? "J'ai de quoi travailler : la direction artistique peut commencer."
              : "La forme peut rester ouverte : elle s'affine pendant la direction artistique, en voyant les pistes."}
          </p>
        </aside>
      </div>
    </>
  );
}

function Recap({
  fiche,
  etat,
  livrable,
  changerLivrable,
  aller,
  nomChoisi,
  modifier,
  projetId,
}: {
  fiche: FichePubliciste;
  etat: EtatProjet;
  livrable: Livrable | undefined;
  changerLivrable: () => void;
  aller: (id: EtapePubliciste) => void;
  nomChoisi: (e: string) => string | null;
  modifier: (f: (e: EtatProjet) => EtatProjet) => void;
  projetId: string | null;
}) {
  const [confirmer, setConfirmer] = useState(false);
  // `id` : l'étape où l'on modifie, ou une action (le livrable) ; absent, la ligne ne se modifie pas d'ici.
  const ligne = (k: string, id: EtapePubliciste | (() => void) | null, val: string | null, detail?: string) => (
    <div className={styles.l} key={k}>
      <span className={styles.k}>{k}</span>
      <span className={[styles.v, val ? "" : styles.vVide].join(" ")}>
        {val || "À choisir"}
        {detail && <small>{detail}</small>}
      </span>
      {id ? (
        <button type="button" onClick={() => (typeof id === "function" ? id() : aller(id))}>
          {val ? "Modifier" : "Choisir"}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
  const sb = etat.storyboard;
  const video = livrable === "film-video";
  const manque =
    (["visuel", "typo", "couleurs", "musique", "voix"] as const).filter((k) => !etat.choix[k]).length + (etat.storyboard ? 0 : 1) + (nomLivrable(livrable) ? 0 : 1);
  const qualites = sb ? qualitesPlans(sb.scenes, etat.qualites) : {};
  const sugg = sb ? suggererSoignes(sb.scenes) : {};
  const changerQualite = (id: string, q: QualitePlan) => modifier((e) => ({ ...e, qualites: { ...qualitesPlans(e.storyboard?.scenes ?? [], e.qualites), [id]: q } }));
  const nbMod = sb ? sb.scenes.filter(sceneModifiee).length : 0;
  const resumeSb = sb
    ? [nbMod ? `${nbMod} scène${nbMod > 1 ? "s modifiées" : " modifiée"}` : "", sb.commentaire.trim() ? "une remarque sur l'ensemble" : ""].filter(Boolean).join(" · ") || "Accepté tel quel"
    : null;
  const recommencer = () => {
    setConfirmer(false);
    modifier((e) => ({
      ...e,
      etape: "visuel",
      choix: {},
      direction: {},
      storyboard: undefined,
      valide: undefined,
      production: undefined,
      voix: e.voix ? { ...e.voix, extraits: {}, lignes: undefined, ecartees: [], jeu: undefined } : undefined,
    }));
  };
  const lancer = () =>
    modifier((e) => ({
      ...e,
      valide: true,
      etape: "production",
      // Film vidéo : la qualité de chaque plan est figée au lancement (choix de l'auteur, sinon la suggestion).
      ...(e.livrable === "film-video" && e.storyboard ? { qualites: qualitesPlans(e.storyboard.scenes, e.qualites) } : {}),
      production: e.production ?? { lancee: new Date().toISOString(), images: {}, depense: 0 },
    }));
  const voix = (etat.choix.voix as Parameters<typeof lignesManquantes>[1] | undefined) ?? "charon";
  const aDire = sb ? lignesManquantes(etat, voix, sb.scenes).length : 0;
  const devis = video && sb ? devisVideo(sb.scenes, qualites, aDire) : devisProduction(sb?.scenes.length ?? 0, aDire);
  const devisImages = devisProduction(sb?.scenes.length ?? 0, aDire).reduce((a, d) => a + (d.cout ?? 0), 0);
  const totalDevis = devis.reduce((a, d) => a + (d.cout ?? 0), 0);
  const eur = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $";
  return (
    <>
      <Entete n={7} titre="Résumé" sous="Vérifiez vos choix et ce que coûtera la production. Rien n'est fabriqué avant votre accord." />
      <Bulle>
        {manque ? (
          <p>{`Il reste ${manque === 1 ? "un choix" : `${manque} choix`} à faire avant de lancer la production.`}</p>
        ) : etat.valide ? (
          <p>La direction est validée et la production lancée. Vous la suivez à l&apos;étape Production, où vous pouvez refaire une image ou la musique.</p>
        ) : (
          <>
            {video ? (
              <p>
                Vous avez choisi un <strong>film vidéo</strong> : chaque scène devient un vrai plan filmé, qui part de son image finale. Je peins d&apos;abord les images, puis je les fais
                bouger, puis je monte le film avec la voix et la musique.
                {Object.keys(sugg).length > 0 &&
                  !etat.qualites &&
                  ` Je vous propose de soigner ${Object.keys(sugg).length === 1 ? "un plan" : "deux plans"} : ${Object.keys(sugg).length === 1 ? "c'est un gros plan" : "ce sont des gros plans"}, là où la qualité standard se trompe le plus. Changez-le plan par plan si vous voulez.`}
              </p>
            ) : (
              <p>
                Tout est choisi. Si vous validez, je lance la production : <strong>une image finale par scène</strong>, la <strong>musique complète</strong>, la voix, puis le montage en vidéo
                verticale.
              </p>
            )}
            <p>Vous suivrez tout à l&apos;étape Production, où vous pourrez refaire une image ou la musique sans tout relancer.</p>
          </>
        )}
      </Bulle>
      <div className={styles.recap}>
        {/* Le livrable de l'étape 0 ; la forme dite au brief reste en détail. Plus modifiable une fois la production lancée. */}
        {ligne("Catégorie", etat.valide ? null : changerLivrable, nomLivrable(livrable), fiche.forme.forme ? `Au brief : ${fiche.forme.forme}` : undefined)}
        {ligne("Durée", "storyboard", sb ? `${dureeTotale(sb.scenes)} s` : `≈ ${dureeVisee(fiche.forme.forme)} s`, sb ? undefined : "Visée au brief")}
        {ligne("Style", "visuel", nomChoisi("visuel"))}
        {ligne("Couleurs", "couleurs", nomChoisi("couleurs"))}
        {ligne("Typographie", "typo", nomChoisi("typo"), etat.choix.typo ? POLICES.find((p) => p.id === etat.choix.typo)?.detail : undefined)}
        {ligne("Musique", "musique", nomChoisi("musique"))}
        {ligne("Voix", "voix", nomChoisi("voix"), etat.choix.voix ? `Jeu : ${etat.voix?.jeu ? JEUX_VOIX.find((j) => j.id === etat.voix?.jeu)?.nom : "à préciser"}` : undefined)}
        {ligne("Storyboard", "storyboard", resumeSb, sb ? `${sb.scenes.length} scènes` : undefined)}
      </div>
      {video && sb && (
        <>
          <div className={styles.qualites}>
            <div className={styles.qualite}>
              <b>Standard</b>
              <span>Vrai mouvement, rapide. Peut dériver en fin de plan : un objet qui flotte, un personnage qui sort du cadre.</span>
              <span className={styles.mono}>Veo 3.1 Lite · 1080p · {eur(PRIX_SECONDE_VIDEO.std)} la seconde</span>
            </div>
            <div className={[styles.qualite, styles.qualiteS].join(" ")}>
              <b>Soigné</b>
              <span>Plus fidèle à l&apos;image de départ, mains et visages plus justes. Pour les plans qui portent le film.</span>
              <span className={styles.mono}>Veo 3.1 · 1080p · {eur(PRIX_SECONDE_VIDEO.soigne)} la seconde</span>
            </div>
          </div>
          <section className={styles.plans} aria-labelledby="t-plans">
            <div className={styles.plansTete}>
              <h3 id="t-plans">Les {sb.scenes.length} plans</h3>
              <span className={styles.note}>
                {sb.scenes.filter((s) => qualites[s.id] === "std").length} standard · {sb.scenes.filter((s) => qualites[s.id] === "soigne").length} soigné
                {sb.scenes.filter((s) => qualites[s.id] === "soigne").length > 1 ? "s" : ""}
              </span>
            </div>
            <table>
              <thead>
                <tr>
                  <th />
                  <th>Scène</th>
                  <th>Durée</th>
                  <th>Qualité</th>
                  <th style={{ textAlign: "right" }}>Coût</th>
                </tr>
              </thead>
              <tbody>
                {sb.scenes.map((s, i) => (
                  <tr key={s.id} className={qualites[s.id] === "soigne" ? styles.soigne : undefined}>
                    <td className={styles.n}>{String(i + 1).padStart(2, "0")}</td>
                    <td className={styles.tt}>
                      <b>{s.titre}</b>
                      {sugg[s.id] && (
                        <span className={styles.sugg}>
                          <b>Suggéré soigné. </b>
                          {sugg[s.id]}
                        </span>
                      )}
                    </td>
                    <td className={styles.cDur}>
                      <span className={styles.dur}>
                        {s.duree} s → plan de {dureePlan(s.duree)} s
                      </span>
                    </td>
                    <td className={styles.cQ}>
                      <span className={styles.seg} role="group" aria-label={`Qualité du plan ${i + 1}`}>
                        {(["std", "soigne"] as const).map((q) => (
                          <button
                            key={q}
                            type="button"
                            className={q === "soigne" ? styles.segS : undefined}
                            aria-pressed={qualites[s.id] === q}
                            disabled={!!etat.valide}
                            onClick={() => changerQualite(s.id, q)}
                          >
                            {q === "std" ? "Standard" : "Soigné"}
                          </button>
                        ))}
                      </span>
                    </td>
                    <td className={styles.prix}>{eur(prixPlan(s.duree, qualites[s.id]))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className={styles.plansPied}>
              Un plan filmé dure 4, 6 ou 8 secondes : je prends la durée juste au-dessus de la scène, et le montage n&apos;en garde que le début. Sans son : la voix et la musique sont les
              vôtres.
            </div>
          </section>
        </>
      )}
      <div className={styles.couts}>
        <Couts etat={etat} />
        {!etat.valide && sb && (
          <>
            <b style={{ marginTop: 10 }}>Ce que va coûter la production</b>
            {devis.map((d) => (
              <div key={d.libelle}>
                <span>{d.libelle}</span>
                <span>{d.cout === null ? d.note : d.cout === 0 ? eur(0) : `≈ ${eur(d.cout)}`}</span>
              </div>
            ))}
            <div className={styles.tot}>
              <span>Total estimé</span>
              <span>≈ {eur(totalDevis)} + voix</span>
            </div>
            {video && <span className={styles.note}>Le même film en images animées coûterait ≈ {eur(devisImages)}.</span>}
          </>
        )}
      </div>
      {!etat.valide && sb && (
        <p className={styles.note} style={{ margin: 0, maxWidth: 760 }}>
          {video
            ? "Environ dix minutes : un plan met deux minutes à se filmer, trois à la fois. Ensuite, un plan refait coûte son prix ci-dessus, une image ≈ 0,14 $, la musique ≈ 0,08 $."
            : "Environ quatre minutes. Ensuite, une image refaite coûte ≈ 0,14 $, la musique ≈ 0,08 $."}
        </p>
      )}
      {etat.valide ? (
        <div className={styles.actionsRecap}>
          <button type="button" className={[styles.bouton, styles.corail].join(" ")} onClick={() => aller("production")}>
            Suivre la production
          </button>
        </div>
      ) : confirmer ? (
        <div className={styles.confirmer} role="alert">
          <span>Effacer toute la direction artistique de ce projet (pistes, choix, voix lues, storyboard) ? Le brief est gardé.</span>
          <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={() => setConfirmer(false)}>
            Annuler
          </button>
          <button type="button" className={[styles.bouton, styles.corail].join(" ")} onClick={recommencer}>
            Tout recommencer
          </button>
        </div>
      ) : (
        <div className={styles.actionsRecap}>
          <button type="button" className={[styles.bouton, styles.corail].join(" ")} disabled={manque > 0 || !projetId} onClick={lancer}>
            Valider et lancer la production
          </button>
          <button type="button" className={[styles.bouton, styles.leger].join(" ")} onClick={() => setConfirmer(true)} disabled={!projetId}>
            Tout recommencer
          </button>
        </div>
      )}
    </>
  );
}


/** Ce qu'a coûté la direction artistique, mesuré, puis l'estimation de la production — comme le bloc de la maquette. */
const coutDirectionSeule = (etat: EtatProjet) => Math.round((coutDirection(etat.direction, etat.depenseTexte).total + coutCroquis(etat.storyboard)) * 100) / 100;
const coutTotal = (etat: EtatProjet) => Math.round((coutDirectionSeule(etat) + (etat.production?.depense ?? 0)) * 100) / 100;

function Couts({ etat }: { etat: EtatProjet }) {
  const c = coutDirection(etat.direction, etat.depenseTexte);
  const n = (etat.direction?.visuel?.visuel ?? []).filter((p) => p.cout !== undefined).length;
  const nm = (etat.direction?.musique?.musique ?? []).filter((p) => p.cout !== undefined).length;
  const nc = (etat.storyboard?.scenes ?? []).filter((s) => s.coutCroquis !== undefined).length;
  const total = coutTotal(etat);
  const eur = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $";
  return (
    <>
      <b>Déjà engagé{etat.production ? "" : " : la direction artistique"}</b>
      {total === 0 ? (
        <div>
          <span>Rien n&apos;a encore été généré pour ce projet.</span>
          <span>0,00 $</span>
        </div>
      ) : (
        <>
          <div>
            <span>Pistes et storyboard (texte)</span>
            <span>{eur(c.texte)}</span>
          </div>
          {n > 0 && (
            <div>
              <span>{n} planche{n > 1 ? "s" : ""} d&apos;ambiance</span>
              <span>{eur(c.planches)}</span>
            </div>
          )}
          {nm > 0 && (
            <div>
              <span>
                {nm} extrait{nm > 1 ? "s" : ""} de musique
              </span>
              <span>{eur(c.musique)}</span>
            </div>
          )}
          {nc > 0 && (
            <div>
              <span>Storyboard, {nc} croquis</span>
              <span>{eur(coutCroquis(etat.storyboard))}</span>
            </div>
          )}
          {etat.production && (
            <div>
              <span>Production (images, musique, retouches)</span>
              <span>{eur(etat.production.depense)}</span>
            </div>
          )}
          <div>
            <span>Voix (facturées par Google et Mistral)</span>
            <span>non relevé</span>
          </div>
          <div className={styles.tot}>
            <span>Total hors voix</span>
            <span>{eur(total)}</span>
          </div>
        </>
      )}
    </>
  );
}
