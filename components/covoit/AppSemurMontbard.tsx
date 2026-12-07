"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import s from "./semurMontbard.module.css";
import { ajouterJours, dateLisible, JOURS_COURTS, jourSemaine, libelleComplet, TRAINS, trainParId } from "@/lib/covoit/horaires";
import { cheminAnnonce, lienWhatsApp, messageWhatsApp } from "@/lib/covoit/partage";
import { CARBURANTS, telephoneInternational, type Carburant, type Compte, type Sorte, type VueAnnonce } from "@/lib/covoit/regles";

/**
 * Semur-Montbard — l'application des voyageurs. Parcours ALLÉGÉ (maquette
 * validée le 07/12, après les remarques d'un premier testeur : inscription
 * trop lourde, champs inutiles) :
 *  - on REGARDE sans compte : les trajets s'ouvrent tout de suite, groupés
 *    par train ;
 *  - toute action (demander, proposer, cloche, publier) demande l'e-mail dans
 *    une feuille, puis un code ; un nouveau voyageur donne prénom et
 *    téléphone sur UN écran, et l'action en attente part aussitôt ;
 *  - PAS de mot de passe : un code par nouvel appareil, puis on reste connecté ;
 *  - la cloche d'un train remplace « train habituel » + jours de voyage ;
 *  - le carburant du bandeau se choisit dans le bandeau, retenu sur l'appareil.
 */

interface TrainDuJour {
  id: string;
  sens: "aller" | "retour";
  depart: string;
  arrivee: string;
  heure: string;
  annonces: VueAnnonce[];
}
interface Jour {
  jour: string;
  trains: TrainDuJour[];
}
interface Etat {
  compte: Compte | null;
  aujourdhui: string;
  jours: Jour[];
}
interface Infos {
  route: { niveau: "alerte" | "rien"; texte: string } | null;
  choix: Carburant;
  carburant: {
    nom: string;
    meilleure: { nom: string; prix: string };
    stations: { nom: string; prix: string | null }[];
    maj: string | null;
  } | null;
}

/** Ce que le voyageur voulait faire avant de s'identifier : fait dès qu'il l'est. */
type Intention =
  | { type: "connexion" }
  | { type: "proposer" }
  | { type: "suivre"; trainId: string }
  | { type: "accord"; annonceId: string };

type Ecran =
  | { nom: "trajets" }
  | { nom: "code" }
  | { nom: "identite" }
  | { nom: "publier" }
  | { nom: "annonce"; id: string }
  | { nom: "profil" };

const CLE_CARBURANT = "getgents:semur-montbard:carburant";
const CLE_ADRESSE = "getgents:semur-montbard:adresseDepart";
const NOM_CARBURANT: Record<Carburant, string> = { gazole: "Gazole", e10: "SP95-E10", sp98: "SP98", electrique: "Électrique" };

async function appel<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  const corps = (await r.json().catch(() => ({}))) as T & { erreur?: string };
  if (!r.ok) throw Object.assign(new Error(corps.erreur ?? "Une erreur est survenue."), { status: r.status });
  return corps;
}

// ── Petites aides d'affichage ─────────────────────────────────────────────

function teinte(nom: string): string {
  let h = 0;
  for (const ch of nom.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return s[`av${h % 6}`];
}
const initiale = (prenom: string) => (prenom.trim()[0] ?? "?").toUpperCase();
/** « 06:25 » → « 6 h 25 ». */
const heureLisible = (h: string | null) => (h ? `${Number(h.slice(0, 2))} h ${h.slice(3)}` : "");
/** « jeudi 4 ». */
const jourCourt = (jour: string) => dateLisible(jour).split(" ").slice(0, 2).join(" ");
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
function heureMoins(h: string, minutes: number): string {
  const [hh, mm] = h.split(":").map(Number);
  const t = (hh * 60 + mm - minutes + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
function ilYa(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${pluriel(Math.round(h / 24), "jour")}`;
}
/** « arrivée Paris 08:09 » / « TGV de Paris 19:18 » : la seconde heure d'un train, la première étant celle de Montbard. */
const detailTrain = (t: Pick<TrainDuJour, "sens" | "depart" | "arrivee">) => (t.sens === "aller" ? `arrivée Paris ${t.arrivee}` : `arrivée Montbard ${t.arrivee}`);
const lireLocal = (cle: string) => {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
};
const ecrireLocal = (cle: string, v: string) => {
  try {
    localStorage.setItem(cle, v);
  } catch {
    /* stockage indisponible : le choix vaut pour la visite */
  }
};

function Cloche({ taille = 20, pleine }: { taille?: number; pleine: boolean }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill={pleine ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

/** L'heure à Montbard d'un train, telle qu'elle s'applique dans les jours affichés. */
function heureDuTrain(trainId: string, etat: Etat | null): string {
  for (const j of etat?.jours ?? []) {
    const t = j.trains.find((x) => x.id === trainId);
    if (t) return t.heure;
  }
  return "";
}

/** Une annonce et son train, où qu'elle soit dans les 8 jours. */
function annonceDe(id: string, etat: Etat | null): { a: VueAnnonce; train: TrainDuJour } | null {
  for (const j of etat?.jours ?? []) for (const t of j.trains) for (const a of t.annonces) if (a.id === id) return { a, train: t };
  return null;
}

// ── L'application ─────────────────────────────────────────────────────────

export default function AppSemurMontbard({ connecte, annonceInitiale }: { connecte: boolean; annonceInitiale?: string }) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);
  const [ecran, setEcran] = useState<Ecran>(annonceInitiale ? { nom: "annonce", id: annonceInitiale } : { nom: "trajets" });
  const [jour, setJour] = useState<string | null>(null);
  const [toast, setToast] = useState<{ texte: string; erreur?: boolean } | null>(null);
  const [feuille, setFeuille] = useState(false);
  const [intention, setIntention] = useState<Intention>({ type: "connexion" });
  const [email, setEmail] = useState("");
  const [jourPublication, setJourPublication] = useState<string | null>(null);
  // Changements d'horaire : montrés à un voyageur connecté, jamais à un visiteur.
  const [voitChangements, setVoitChangements] = useState(connecte);

  const recharger = useCallback(async (): Promise<Etat | null> => {
    try {
      const e = await appel<Etat>("/api/semur-montbard/etat");
      setEtat(e);
      setErreurChargement(null);
      return e;
    } catch (x) {
      setErreurChargement((x as Error).message);
      return null;
    }
  }, []);

  useEffect(() => {
    void recharger();
  }, [recharger]);

  // Revenir sur l'onglet relit les trajets : une réponse a pu arriver entre-temps.
  useEffect(() => {
    const f = () => {
      if (document.visibilityState === "visible") void recharger();
    };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [recharger]);

  const compte = etat?.compte ?? null;
  const jourAffiche = jour ?? etat?.aujourdhui ?? null;

  // Ouvert par le lien partagé d'une annonce : le jour affiché derrière est le sien.
  const annonceVue = useRef(false);
  useEffect(() => {
    if (!annonceInitiale || !etat || annonceVue.current) return;
    annonceVue.current = true;
    const trouve = annonceDe(annonceInitiale, etat);
    if (trouve) setJour(trouve.a.jour);
  }, [annonceInitiale, etat]);

  const aller = (e: Ecran) => {
    setToast(null);
    // Quitter l'annonce du lien partagé : l'adresse redevient celle de l'application.
    if (annonceInitiale && location.pathname !== "/semur-montbard") history.replaceState(null, "", "/semur-montbard");
    setEcran(e);
    document.querySelector(`.${s.page}`)?.scrollTo({ top: 0 });
  };

  /** Fait ce que le voyageur voulait, une fois identifié et son profil complet. */
  async function accomplir(i: Intention, base: Etat | null): Promise<void> {
    try {
      if (i.type === "proposer") {
        setJourPublication(jourAffiche);
        aller({ nom: "publier" });
        return;
      }
      if (i.type === "connexion") {
        aller({ nom: "trajets" });
        setToast({ texte: "Vous êtes connecté sur cet appareil." });
        return;
      }
      if (i.type === "suivre") {
        const suivi = base?.compte?.trainsSuivis.includes(i.trainId) ?? false;
        const heure = heureDuTrain(i.trainId, base);
        await appel("/api/semur-montbard/suivis", { method: "PUT", body: JSON.stringify({ trainId: i.trainId, suivre: !suivi }) });
        await recharger();
        aller({ nom: "trajets" });
        setToast({
          texte: suivi ? `Vous ne suivez plus le train de ${heure}.` : `Vous suivez le train de ${heure}. Un e-mail dès qu'une place ou une demande y apparaît.`,
        });
        return;
      }
      const trouve = annonceDe(i.annonceId, base);
      await appel(`/api/semur-montbard/annonces/${i.annonceId}/accord`, { method: "POST" });
      await recharger();
      aller({ nom: "trajets" });
      const qui = trouve?.a.auteur ?? "ce voyageur";
      setToast({
        texte:
          trouve?.a.sorte === "demande"
            ? `Place proposée à ${qui}. Vous serez prévenu par e-mail de sa réponse.`
            : `Demande envoyée à ${qui}. Vous serez prévenu par e-mail de sa réponse.`,
      });
    } catch (x) {
      await recharger();
      aller({ nom: "trajets" });
      setToast({ texte: (x as Error).message, erreur: true });
    }
  }

  /** Point d'entrée de toute action : feuille e-mail si besoin, « Dernière étape » si le profil manque. */
  function agir(i: Intention) {
    setIntention(i);
    if (!compte) {
      setToast(null);
      setFeuille(true);
      return;
    }
    if (!compte.complet) {
      aller({ nom: "identite" });
      return;
    }
    void accomplir(i, etat);
  }

  // Après le code : un voyageur connu fait son action, un nouveau donne prénom et téléphone.
  async function apresCode(complet: boolean) {
    setVoitChangements(true);
    const e = await recharger();
    if (!complet) {
      aller({ nom: "identite" });
      return;
    }
    await accomplir(intention, e);
  }

  // ── Rendu ──
  let contenu: ReactNode;
  const ouverte = ecran.nom === "annonce" ? annonceDe(ecran.id, etat) : null;
  if (!etat) {
    contenu = (
      <div className={s.corps}>
        {erreurChargement ? (
          <>
            <p className={s.erreur} role="alert">
              {erreurChargement}
            </p>
            <button type="button" className={s.btn2} onClick={() => void recharger()}>
              Réessayer
            </button>
          </>
        ) : (
          <p className={s.petit}>Chargement…</p>
        )}
      </div>
    );
  } else if (ecran.nom === "code") {
    contenu = <EcranCode email={email} onRetour={() => aller({ nom: "trajets" })} onValide={apresCode} />;
  } else if (ecran.nom === "identite" && compte) {
    contenu = (
      <EcranIdentite
        compte={compte}
        rappel={rappelDe(intention, etat)}
        onTermine={async () => {
          const e = await recharger();
          await accomplir(intention, e);
        }}
      />
    );
  } else if (ecran.nom === "publier" && compte?.complet) {
    contenu = (
      <EcranPublier
        etat={etat}
        jourInitial={jourPublication ?? jourAffiche!}
        onRetour={() => aller({ nom: "trajets" })}
        onPublie={async (texte, jourPublie) => {
          await recharger();
          setJour(jourPublie);
          aller({ nom: "trajets" });
          setToast({ texte });
        }}
      />
    );
  } else if (ouverte) {
    contenu = (
      <EcranAnnonce
        annonce={ouverte.a}
        train={ouverte.train}
        onRetour={() => aller({ nom: "trajets" })}
        onChange={async (texte, fermer) => {
          await recharger();
          if (fermer) {
            aller({ nom: "trajets" });
            if (texte) setToast({ texte });
          }
        }}
        onAction={(i) => agir(i)}
      />
    );
  } else if (ecran.nom === "profil" && compte?.complet) {
    contenu = (
      <EcranProfil
        compte={compte}
        etat={etat}
        onRetour={() => aller({ nom: "trajets" })}
        onChange={async () => void (await recharger())}
        onSorti={async (texte) => {
          setVoitChangements(false);
          await recharger();
          aller({ nom: "trajets" });
          setToast({ texte });
        }}
      />
    );
  } else {
    const j = etat.jours.find((x) => x.jour === jourAffiche) ?? etat.jours[0];
    const n = j.trains.reduce((k, t) => k + t.annonces.length, 0);
    contenu = (
      <>
        <div className={s.top}>
          <div>
            <p className={s.bonj}>{compte?.complet ? `Bonjour ${compte.prenom}` : "Semur ⇄ Montbard"}</p>
            <h1 className={s.titre}>
              {majuscule(jourCourt(j.jour))} · <em>{n === 0 ? "aucune annonce" : pluriel(n, "annonce")}</em>
            </h1>
          </div>
          {compte ? (
            <button
              type="button"
              className={s.av}
              aria-label={compte.complet ? `Profil de ${compte.prenom}` : "Compléter mon profil"}
              onClick={() => (compte.complet ? aller({ nom: "profil" }) : agir({ type: "connexion" }))}
            >
              {compte.complet ? initiale(compte.prenom) : "?"}
            </button>
          ) : (
            <button type="button" className={s.conn} onClick={() => agir({ type: "connexion" })}>
              Se connecter
            </button>
          )}
        </div>
        {toast && (
          <p className={`${toast.erreur ? s.erreur : s.ok} ${s.toast}`} role={toast.erreur ? "alert" : "status"}>
            {toast.texte}
          </p>
        )}
        <div className={s.jours} role="group" aria-label="Jour">
          {etat.jours.map((x) => (
            <button
              key={x.jour}
              type="button"
              className={s.jb}
              aria-pressed={x.jour === j.jour}
              aria-label={dateLisible(x.jour)}
              onClick={() => {
                setToast(null);
                setJour(x.jour);
              }}
            >
              {JOURS_COURTS[jourSemaine(x.jour) - 1]}
              <b>{Number(x.jour.slice(8))}</b>
            </button>
          ))}
        </div>
        <Bandeau jour={j.jour} aujourdhui={etat.aujourdhui} />
        {compte?.complet && voitChangements && <ChangementsHoraires aujourdhui={etat.aujourdhui} compte={compte} />}
        <div className={s.liste}>
          {(["aller", "retour"] as const).map((sens) => {
            const trains = j.trains.filter((t) => t.sens === sens);
            const avec = trains.filter((t) => t.annonces.length);
            const vides = trains.filter((t) => !t.annonces.length);
            return (
              <div key={sens} className={s.bloc}>
                <h2 className={s.sec}>{sens === "aller" ? "Aller · Montbard → Paris" : "Retour · Paris → Montbard"}</h2>
                {avec.map((t) => {
                  const suivi = !!compte?.trainsSuivis.includes(t.id);
                  return (
                    <div key={t.id} className={s.bloc}>
                      <div className={s.th}>
                        <span className={s.hh}>{t.heure}</span>
                        <span className={s.hd}>{detailTrain(t)}</span>
                        <button
                          type="button"
                          className={s.clocheI}
                          aria-pressed={suivi}
                          aria-label={`${suivi ? "Ne plus suivre" : "Suivre"} le train de ${t.heure}`}
                          onClick={() => agir({ type: "suivre", trainId: t.id })}
                        >
                          <Cloche pleine={suivi} />
                        </button>
                      </div>
                      {t.annonces.map((a) => (
                        <CarteAnnonce key={a.id} a={a} train={t} onAgir={() => agir({ type: "accord", annonceId: a.id })} onOuvrir={() => aller({ nom: "annonce", id: a.id })} />
                      ))}
                    </div>
                  );
                })}
                {vides.length > 0 && (
                  <div className={s.calme}>
                    <span>Personne encore sur</span>
                    {vides.map((t) => {
                      const suivi = !!compte?.trainsSuivis.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={s.cloche}
                          aria-pressed={suivi}
                          aria-label={`${suivi ? "Ne plus suivre" : "Suivre"} le train de ${t.heure}`}
                          onClick={() => agir({ type: "suivre", trainId: t.id })}
                        >
                          <Cloche taille={16} pleine={suivi} />
                          {t.heure}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          <p className={s.petit}>Touchez la cloche d&apos;un train pour recevoir un e-mail dès qu&apos;une place ou une demande y apparaît.</p>
        </div>
        <div className={s.ctaZone}>
          <button type="button" className={s.cta} onClick={() => agir({ type: "proposer" })}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Proposer ou chercher un trajet
          </button>
        </div>
      </>
    );
  }

  return (
    <div className={s.page}>
      <div className={s.app}>
        <main style={{ display: "flex", flexDirection: "column", flex: 1 }}>{contenu}</main>
      </div>
      {feuille && (
        <FeuilleEmail
          intention={intention}
          etat={etat}
          emailInitial={email}
          onFermer={() => setFeuille(false)}
          onEnvoye={(e) => {
            setEmail(e);
            setFeuille(false);
            aller({ nom: "code" });
          }}
        />
      )}
    </div>
  );
}

// ── Textes qui dépendent de l'action en attente ───────────────────────────

interface Rappel {
  titre: string;
  texte: string;
  initiale: string;
  rappel: string;
  bouton: string;
}
function rappelDe(i: Intention, etat: Etat | null): Rappel {
  if (i.type === "proposer")
    return {
      titre: "Proposer ou chercher un trajet",
      texte: "Indiquez votre e-mail : on vous envoie un code, puis vous publiez votre trajet.",
      initiale: "+",
      rappel: "Publier un trajet",
      bouton: "Continuer vers mon trajet",
    };
  if (i.type === "suivre") {
    const h = heureDuTrain(i.trainId, etat);
    return {
      titre: `Suivre le train de ${h}`,
      texte: "Indiquez votre e-mail : vous serez prévenu dès qu'une place ou une demande apparaît sur ce train.",
      initiale: h.slice(0, 2),
      rappel: `Alerte sur le train de ${h}`,
      bouton: "Activer l'alerte",
    };
  }
  if (i.type === "accord") {
    const trouve = annonceDe(i.annonceId, etat);
    const qui = trouve?.a.auteur ?? "ce voyageur";
    const h = trouve?.train.heure ?? "";
    return trouve?.a.sorte === "demande"
      ? {
          titre: `Proposer une place à ${qui}`,
          texte: "Indiquez votre e-mail : on vous envoie un code, puis votre proposition part.",
          initiale: initiale(qui),
          rappel: `Place proposée à ${qui} · ${h}`,
          bouton: `Proposer une place à ${qui}`,
        }
      : {
          titre: `Demander une place à ${qui}`,
          texte: "Indiquez votre e-mail : on vous envoie un code, puis votre demande part.",
          initiale: initiale(qui),
          rappel: `Demande à ${qui} · ${h}`,
          bouton: `Envoyer ma demande à ${qui}`,
        };
  }
  return { titre: "Se connecter", texte: "On vous envoie un code à 6 chiffres.", initiale: "✓", rappel: "Connexion", bouton: "Continuer" };
}

// ── Carte d'une annonce ───────────────────────────────────────────────────

function detailAnnonce(a: VueAnnonce, t: TrainDuJour): string {
  if (a.sorte === "demande") return a.estMoi ? "Vous cherchez une place" : "Cherche une place";
  if (t.sens === "aller") return `Part ${a.lieu ? `de ${a.lieu} ` : ""}à ${heureLisible(a.depart)}`;
  return `Rendez-vous à la gare à ${heureLisible(a.depart)}`;
}

function CarteAnnonce({ a, train, onAgir, onOuvrir }: { a: VueAnnonce; train: TrainDuJour; onAgir: () => void; onOuvrir: () => void }) {
  const offre = a.sorte === "offre";
  const label = offre ? (a.restantes ? pluriel(a.restantes, "place") : "Complet") : "Cherche";
  const lblCls = offre ? (a.restantes ? s.lO : s.lP) : s.lD;
  if (a.estMoi) {
    const attente = a.recus.filter((r) => r.statut === "envoyee");
    const acceptes = a.recus.filter((r) => r.statut === "acceptee").length;
    return (
      <div className={`${s.c} ${s.mien}`}>
        <div className={s.cl}>
          <span className={`${s.p} ${s.vous}`} aria-hidden="true">
            V
          </span>
          <div>
            <p className={s.quiNom}>Vous</p>
            <p className={s.det}>{detailAnnonce(a, train)}</p>
          </div>
          <span className={`${s.lbl} ${lblCls}`}>{label}</span>
        </div>
        {attente.length > 0 ? (
          <button type="button" className={s.alerteD} onClick={onOuvrir}>
            <span className={s.pastille}>{attente.length}</span>
            {attente.map((r) => r.prenom).join(", ")}{" "}
            {offre
              ? attente.length > 1
                ? "demandent une place"
                : "demande une place"
              : attente.length > 1
                ? "vous proposent une place"
                : "vous propose une place"}{" "}
            · Répondre
          </button>
        ) : (
          <button type="button" className={s.lien} style={{ padding: 0 }} onClick={onOuvrir}>
            {offre
              ? acceptes
                ? `${pluriel(acceptes, "passager")} ${acceptes > 1 ? "acceptés" : "accepté"} · Voir`
                : "Voir mon annonce"
              : acceptes
                ? "C'est convenu · Voir"
                : "Voir ma demande"}{" "}
            ›
          </button>
        )}
      </div>
    );
  }
  const statut = a.monAccord?.statut;
  return (
    <div className={s.c}>
      <div className={s.cl}>
        <span className={`${s.p} ${teinte(a.auteur)}`} aria-hidden="true">
          {initiale(a.auteur)}
        </span>
        <div>
          <p className={s.quiNom}>{a.auteur}</p>
          <p className={s.det}>{detailAnnonce(a, train)}</p>
        </div>
        <span className={`${s.lbl} ${lblCls}`}>{label}</span>
      </div>
      {statut === "acceptee" ? (
        <button type="button" className={`${s.mini} ${s.fait}`} onClick={onOuvrir}>
          C&apos;est convenu · Voir le numéro
        </button>
      ) : statut === "envoyee" ? (
        <button type="button" className={`${s.mini} ${s.fait}`} onClick={onOuvrir}>
          {offre ? "Demande envoyée" : "Place proposée"}
        </button>
      ) : offre && !a.restantes ? (
        <button type="button" className={s.mini} disabled>
          Plus de place libre
        </button>
      ) : (
        <button type="button" className={s.mini} onClick={onAgir}>
          {offre ? "Demander une place" : "Proposer une place"}
        </button>
      )}
    </div>
  );
}

// ── Bandeau : météo et carburant ──────────────────────────────────────────

function Bandeau({ jour, aujourdhui }: { jour: string; aujourdhui: string }) {
  const [carburant, setCarburant] = useState<Carburant | null>(null);
  const [infos, setInfos] = useState<Infos | null>(null);
  const [ouvert, setOuvert] = useState(false);
  // Le choix est lu sur l'appareil AVANT la première requête (sinon le gazole partait d'abord).
  useEffect(() => {
    setCarburant(CARBURANTS.find((x) => x === lireLocal(CLE_CARBURANT)) ?? "gazole");
  }, []);
  // Le bandeau parle du matin du jour choisi s'il est proche ; sinon de demain.
  const jourInfos = jour <= ajouterJours(aujourdhui, 2) ? jour : ajouterJours(aujourdhui, 1);
  useEffect(() => {
    if (!carburant) return;
    let vivant = true;
    appel<Infos>(`/api/semur-montbard/infos?jour=${jourInfos}&carburant=${carburant}`)
      .then((i) => vivant && setInfos(i))
      .catch(() => vivant && setInfos(null));
    return () => {
      vivant = false;
    };
  }, [jourInfos, carburant]);
  if (!infos || !carburant) return null;
  const alerte = infos.route?.niveau === "alerte";
  const ligne =
    carburant === "electrique"
      ? "Électrique : pas de prix affiché"
      : infos.carburant
        ? `${infos.carburant.nom} le moins cher : ${infos.carburant.meilleure.prix} · ${infos.carburant.meilleure.nom}`
        : `${NOM_CARBURANT[carburant]} : prix indisponibles`;
  return (
    <div className={`${s.meteo} ${alerte ? "" : s.meteoCalme}`}>
      {infos.route && <b>{infos.route.texte}</b>}
      <button type="button" className={s.repli} aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        {ligne} {ouvert ? "▴" : "▾"}
      </button>
      {ouvert && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 6 }}>
          <div className={s.carbs} role="group" aria-label="Votre carburant">
            {CARBURANTS.map((c) => (
              <button
                key={c}
                type="button"
                className={s.cbt}
                aria-pressed={c === carburant}
                onClick={() => {
                  setCarburant(c);
                  ecrireLocal(CLE_CARBURANT, c);
                }}
              >
                {NOM_CARBURANT[c]}
              </button>
            ))}
          </div>
          {carburant !== "electrique" &&
            infos.carburant?.stations.map((st) => (
              <div key={st.nom} className={s.station}>
                <span>{st.nom}</span>
                <b style={{ whiteSpace: "nowrap" }}>{st.prix ?? "—"}</b>
              </div>
            ))}
          <p style={{ margin: 0, fontSize: 12 }}>
            {carburant !== "electrique" && "Prix officiels (prix-carburants.gouv.fr). "}Votre choix est retenu sur ce téléphone.
          </p>
        </div>
      )}
    </div>
  );
}

// ── Feuille « adresse e-mail » ────────────────────────────────────────────

function FeuilleEmail({
  intention,
  etat,
  emailInitial,
  onFermer,
  onEnvoye,
}: {
  intention: Intention;
  etat: Etat | null;
  emailInitial: string;
  onFermer: () => void;
  onEnvoye: (email: string) => void;
}) {
  const [email, setEmail] = useState(emailInitial);
  const [piege, setPiege] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);
  const r = rappelDe(intention, etat);
  useEffect(() => {
    champ.current?.focus();
    const f = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [onFermer]);
  async function envoyer(e: FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/code", { method: "POST", body: JSON.stringify({ email, site: piege }) });
      onEnvoye(email.trim());
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnCours(false);
    }
  }
  return (
    <div className={s.voile} onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <form className={s.feuille} role="dialog" aria-modal="true" aria-labelledby="feuille-titre" onSubmit={envoyer}>
        <span className={s.poignee} aria-hidden="true" />
        <h2 id="feuille-titre" className={s.h2}>
          {r.titre}
        </h2>
        <p className={s.tx}>{r.texte}</p>
        <div>
          <label className={s.lab} htmlFor="sm-email">
            Adresse e-mail
          </label>
          <input ref={champ} id="sm-email" className={s.champ} type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className={s.piege} aria-hidden="true">
          <label htmlFor="sm-site">Site</label>
          <input id="sm-site" tabIndex={-1} autoComplete="off" value={piege} onChange={(e) => setPiege(e.target.value)} />
        </div>
        {erreur && (
          <p className={s.erreur} role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className={s.btn} disabled={enCours}>
          {enCours ? "Envoi…" : "Recevoir un code"}
        </button>
        <p className={s.petit}>Pas de mot de passe : un code à chaque nouvel appareil, puis vous restez connecté.</p>
        <button type="button" className={s.lien} onClick={onFermer}>
          Plus tard, continuer à regarder
        </button>
      </form>
    </div>
  );
}

// ── Code reçu par e-mail ──────────────────────────────────────────────────

function EcranCode({ email, onRetour, onValide }: { email: string; onRetour: () => void; onValide: (complet: boolean) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  async function valider(e: FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setMessage(null);
    try {
      const r = await appel<{ complet: boolean }>("/api/semur-montbard/connexion", { method: "POST", body: JSON.stringify({ email, code }) });
      await onValide(r.complet);
    } catch (x) {
      setMessage({ texte: (x as Error).message, erreur: true });
      setEnCours(false);
    }
  }
  async function renvoyer() {
    setMessage(null);
    try {
      await appel("/api/semur-montbard/code", { method: "POST", body: JSON.stringify({ email }) });
      setMessage({ texte: "Un nouveau code est parti.", erreur: false });
    } catch (x) {
      setMessage({ texte: (x as Error).message, erreur: true });
    }
  }
  return (
    <form className={s.corps} onSubmit={valider}>
      <button type="button" className={s.lien} onClick={onRetour}>
        ‹ Retour aux trajets
      </button>
      <h1 className={s.h}>Saisissez le code</h1>
      <p className={s.tx}>Envoyé à {email}. Valable 10 minutes. Pensez aux indésirables.</p>
      <div>
        <label className={s.lab} htmlFor="sm-code">
          Code à 6 chiffres
        </label>
        <input
          id="sm-code"
          className={`${s.champ} ${s.code}`}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, "").slice(0, 7))}
        />
      </div>
      {message && (
        <p className={message.erreur ? s.erreur : s.ok} role={message.erreur ? "alert" : "status"}>
          {message.texte}
        </p>
      )}
      <button type="submit" className={s.btn} disabled={enCours}>
        {enCours ? "Vérification…" : "Valider"}
      </button>
      <button type="button" className={s.btn2} onClick={renvoyer}>
        Renvoyer un code
      </button>
    </form>
  );
}

// ── Dernière étape : prénom et téléphone ──────────────────────────────────

function EcranIdentite({ compte, rappel, onTermine }: { compte: Compte; rappel: Rappel; onTermine: () => Promise<void> }) {
  const [prenom, setPrenom] = useState(compte.prenom);
  const [telephone, setTelephone] = useState(compte.telephone);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function terminer(e: FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/profil", { method: "PUT", body: JSON.stringify({ prenom, telephone, notifEmail: compte.notifEmail }) });
      await onTermine();
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }
  return (
    <form className={s.corps} onSubmit={terminer}>
      <h1 className={s.h}>Dernière étape</h1>
      <div className={s.rappel}>
        <span className={`${s.p} ${s.av0}`} aria-hidden="true">
          {rappel.initiale}
        </span>
        <span>{rappel.rappel}</span>
      </div>
      <div>
        <label className={s.lab} htmlFor="sm-prenom">
          Prénom
        </label>
        <input id="sm-prenom" className={s.champ} autoComplete="given-name" required maxLength={40} value={prenom} onChange={(e) => setPrenom(e.target.value)} />
      </div>
      <div>
        <label className={s.lab} htmlFor="sm-tel">
          Téléphone
        </label>
        <input id="sm-tel" className={s.champ} type="tel" autoComplete="tel" inputMode="tel" required value={telephone} onChange={(e) => setTelephone(e.target.value)} />
      </div>
      <p className={s.petit}>Les autres voyageurs voient votre prénom et votre commune. Votre numéro n&apos;est donné qu&apos;à la personne avec qui un trajet est convenu.</p>
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className={s.btn} disabled={enCours}>
        {enCours ? "Un instant…" : rappel.bouton}
      </button>
    </form>
  );
}

// ── Publier : un aller, un retour, ou les deux ────────────────────────────

interface Etape {
  heure: string;
  adresse: string;
}

type Sens = "aller" | "retour";
const SENS: Sens[] = ["aller", "retour"];

/** « mar 8 » : un jour abrégé, pour les récapitulatifs. */
const jourAbrege = (j: string) => `${JOURS_COURTS[jourSemaine(j) - 1].toLowerCase()} ${Number(j.slice(8))}`;

/**
 * Publier : deux blocs, « Aller » puis « Retour », chacun avec SA frise de
 * jours puis ses horaires de ce jour — « aller le 7, retour le 9 », ou le
 * même jour (décision de l'éditeur, 07/12 ; `lireLot` revérifie au serveur :
 * au plus un aller et un retour par envoi).
 */
function EcranPublier({
  etat,
  jourInitial,
  onRetour,
  onPublie,
}: {
  etat: Etat;
  jourInitial: string;
  onRetour: () => void;
  onPublie: (toast: string, jour: string) => Promise<void>;
}) {
  const [sorte, setSorte] = useState<Sorte>("offre");
  const [jours, setJours] = useState<Record<Sens, string>>({ aller: jourInitial, retour: jourInitial });
  const [choix, setChoix] = useState<Record<Sens, string | null>>({ aller: null, retour: null });
  const [places, setPlaces] = useState(3);
  const [etapes, setEtapes] = useState<Record<string, Etape>>({});
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const jourDe = (sens: Sens) => jours[sens];
  const trainsDe = (sens: Sens) => (etat.jours.find((j) => j.jour === jourDe(sens))?.trains ?? []).filter((t) => t.sens === sens);
  const choisis = SENS.map((sens) => {
    const t = trainsDe(sens).find((x) => x.id === choix[sens]);
    return t ? { train: t, jour: jourDe(sens) } : null;
  }).filter((x): x is { train: TrainDuJour; jour: string } => !!x);
  const deux = choisis.length === 2;
  const offre = sorte === "offre";

  // Changer le jour d'un sens garde son train s'il circule ce jour-là.
  const choisirJour = (sens: Sens, j: string) => {
    setJours({ ...jours, [sens]: j });
    const id = choix[sens];
    const roule = !!id && !!etat.jours.find((x) => x.jour === j)?.trains.some((t) => t.id === id);
    if (!roule) setChoix({ ...choix, [sens]: null });
  };

  // Valeurs proposées : départ 35 min avant le train à l'aller, l'arrivée au retour.
  const etapeDe = (t: TrainDuJour): Etape =>
    etapes[t.id] ??
    (t.sens === "aller"
      ? { heure: heureMoins(t.heure, 35), adresse: lireLocal(CLE_ADRESSE) ?? "" }
      : { heure: t.arrivee, adresse: "Gare de Montbard, 21500 Montbard" });
  const changerEtape = (t: TrainDuJour, x: Partial<Etape>) => setEtapes({ ...etapes, [t.id]: { ...etapeDe(t), ...x } });

  async function publier() {
    if (!choisis.length) return;
    setEnCours(true);
    setErreur(null);
    try {
      const annonces = choisis.map(({ train: t, jour }) =>
        offre ? { sorte, jour, trainId: t.id, places, depart: etapeDe(t).heure, adresse: etapeDe(t).adresse } : { sorte, jour, trainId: t.id }
      );
      await appel("/api/semur-montbard/annonces", { method: "POST", body: JSON.stringify({ annonces }) });
      const depart = choisis.find((c) => c.train.sens === "aller");
      if (offre && depart) ecrireLocal(CLE_ADRESSE, etapeDe(depart.train).adresse);
      const quoi = offre
        ? deux
          ? "Votre aller et votre retour sont publiés"
          : "Votre place est publiée"
        : deux
          ? "Vos deux demandes sont publiées"
          : "Votre demande est publiée";
      const quand =
        deux && choisis[0].jour !== choisis[1].jour
          ? `(aller ${jourAbrege(choisis[0].jour)}, retour ${jourAbrege(choisis[1].jour)})`
          : `pour ${dateLisible(choisis[0].jour)}`;
      await onPublie(
        `${quoi} ${quand}. ${offre ? "Vous serez prévenu par e-mail de chaque demande." : "Vous suivez ces trains : un e-mail dès qu'une place y apparaît."}`,
        choisis[0].jour
      );
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }

  const carteTrain = (t: TrainDuJour) => {
    const on = choix[t.sens] === t.id;
    return (
      <button key={t.id} type="button" className={s.tr} aria-pressed={on} onClick={() => setChoix({ ...choix, [t.sens]: on ? null : t.id })}>
        <span className={s.trh}>{t.heure}</span>
        <span className={s.trd}>{detailTrain(t)}</span>
      </button>
    );
  };
  const quandSens = (sens: Sens) => ` · ${jourAbrege(jourDe(sens))}`;

  return (
    <div className={s.corps}>
      <button type="button" className={s.lien} onClick={onRetour}>
        ‹ Retour aux trajets
      </button>
      <h1 className={s.h}>{offre ? "Proposer une place" : "Chercher une place"}</h1>
      <div className={s.seg} role="group" aria-label="Type d'annonce">
        <button type="button" className={s.segb} aria-pressed={offre} onClick={() => setSorte("offre")}>
          Je propose une place
        </button>
        <button type="button" className={s.segb} aria-pressed={!offre} onClick={() => setSorte("demande")}>
          Je cherche une place
        </button>
      </div>
      <p className={s.petit}>Un aller, un retour, ou les deux. Touchez un horaire à nouveau pour le retirer.</p>
      {SENS.map((sens) => {
        const trains = trainsDe(sens);
        const nom = sens === "aller" ? "Aller" : "Retour";
        return (
          <div key={sens} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p className={s.lab} style={{ margin: 0 }}>
              {nom} · {sens === "aller" ? "Montbard → Paris" : "Paris → Montbard"}
            </p>
            <div className={s.ligneJours} role="group" aria-label={sens === "aller" ? "Jour de l'aller" : "Jour du retour"}>
              {etat.jours.map((x) => (
                <button
                  key={x.jour}
                  type="button"
                  className={s.jb}
                  aria-pressed={x.jour === jours[sens]}
                  aria-label={dateLisible(x.jour)}
                  onClick={() => choisirJour(sens, x.jour)}
                >
                  {JOURS_COURTS[jourSemaine(x.jour) - 1]}
                  <b>{Number(x.jour.slice(8))}</b>
                </button>
              ))}
            </div>
            <p className={s.sousT} style={{ marginTop: 4 }}>
              Horaire · {jourAbrege(jours[sens])}
            </p>
            {trains.length ? trains.map(carteTrain) : <p className={s.petit}>Aucun train ce jour-là.</p>}
          </div>
        );
      })}
      {offre ? (
        <>
          <div>
            <p className={s.lab}>Places libres</p>
            <div className={s.pas}>
              <button type="button" aria-label="Une place de moins" onClick={() => setPlaces(Math.max(1, places - 1))}>
                −
              </button>
              <output aria-live="polite">{places}</output>
              <button type="button" aria-label="Une place de plus" onClick={() => setPlaces(Math.min(6, places + 1))}>
                +
              </button>
            </div>
          </div>
          {choisis.map(({ train: t }) => {
            const e = etapeDe(t);
            const versParis = t.sens === "aller";
            return (
              <div key={t.id} className={s.carte} style={{ gap: 12 }}>
                <p className={s.titreC}>
                  {versParis ? "Aller" : "Retour"}
                  {quandSens(t.sens)} · {t.heure}
                </p>
                <div>
                  <label className={s.lab} htmlFor={`h-${t.id}`}>
                    {versParis ? "Départ de Semur à" : "Rendez-vous à la gare de Montbard à"}
                  </label>
                  <input id={`h-${t.id}`} className={s.champ} type="time" required value={e.heure} onChange={(x) => changerEtape(t, { heure: x.target.value })} />
                  <p className={s.petit} style={{ marginTop: 6 }}>
                    {versParis ? "Proposé : 35 minutes avant le train. Modifiable." : "Proposé : l'arrivée du train. Modifiable."}
                  </p>
                </div>
                <div>
                  <label className={s.lab} htmlFor={`l-${t.id}`}>
                    Lieu du rendez-vous
                  </label>
                  <input
                    id={`l-${t.id}`}
                    className={s.champ}
                    autoComplete="street-address"
                    placeholder="ex. Place Notre-Dame, 21140 Semur-en-Auxois"
                    value={e.adresse}
                    onChange={(x) => changerEtape(t, { adresse: x.target.value })}
                  />
                </div>
              </div>
            );
          })}
          <p className={s.petit}>Tout le monde voit la commune (écrivez le code postal). L&apos;adresse exacte n&apos;est donnée qu&apos;aux passagers que vous acceptez.</p>
        </>
      ) : (
        <p className={s.petit}>Les conducteurs de ces trains ces jours-là sont prévenus de votre demande. Vous suivez aussi ces trains : un e-mail dès qu&apos;une place y apparaît.</p>
      )}
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <button type="button" className={s.btn} disabled={!choisis.length || enCours} onClick={publier}>
        {enCours
          ? "Publication…"
          : !choisis.length
            ? "Choisissez au moins un train"
            : offre
              ? deux
                ? "Publier l'aller et le retour"
                : "Publier ma place"
              : deux
                ? "Publier mes deux demandes"
                : "Publier ma demande"}
      </button>
    </div>
  );
}

// ── Une annonce : la mienne (demandes reçues) ou celle d'un autre ─────────

function EcranAnnonce({
  annonce: a,
  train,
  onRetour,
  onChange,
  onAction,
}: {
  annonce: VueAnnonce;
  train: TrainDuJour;
  onRetour: () => void;
  onChange: (toast: string | null, fermer: boolean) => Promise<void>;
  onAction: (i: Intention) => void;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [modifier, setModifier] = useState(false);
  const offre = a.sorte === "offre";
  const versParis = train.sens === "aller";

  async function faire(url: string, init: RequestInit, toast: string | null = null, fermer = false) {
    setEnCours(true);
    setErreur(null);
    try {
      await appel(url, init);
      await onChange(toast, fermer);
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnCours(false);
    }
  }
  const repondre = (id: string, action: "accepter" | "refuser" | "annuler") =>
    faire(`/api/semur-montbard/accords/${id}`, { method: "PATCH", body: JSON.stringify({ action }) });

  const lignes = (
    <div className={s.carte}>
      <div className={s.ligne}>
        <span>Train</span>
        <b>
          {train.heure} · {detailTrain(train)}
        </b>
      </div>
      {offre && (
        <>
          <div className={s.ligne}>
            <span>{versParis ? "Départ" : "Rendez-vous à la gare"}</span>
            <b>{heureLisible(a.depart)}</b>
          </div>
          <div className={s.ligne}>
            <span>Lieu</span>
            <b>{a.adresse ?? (a.lieu ? `${a.lieu} · adresse après accord` : "adresse après accord")}</b>
          </div>
          {a.estMoi && (
            <div className={s.ligne}>
              <span>Places</span>
              <b>
                {a.restantes} {a.restantes === 1 ? "libre" : "libres"} sur {a.places}
              </b>
            </div>
          )}
        </>
      )}
    </div>
  );

  if (a.estMoi) {
    const acceptes = a.recus.filter((r) => r.statut === "acceptee").length;
    const attente = a.recus.filter((r) => r.statut === "envoyee").length;
    return (
      <div className={s.corps}>
        <button type="button" className={s.lien} onClick={onRetour}>
          ‹ Retour aux trajets
        </button>
        <div>
          <p className={s.bonj}>
            {offre ? "Votre place" : "Votre demande"} · {dateLisible(a.jour)}
          </p>
          <h1 className={s.h}>
            {versParis ? "Aller" : "Retour"} · {train.heure}
          </h1>
        </div>
        {modifier && offre ? (
          <ModifierAnnonce
            annonce={a}
            versParis={versParis}
            acceptes={acceptes}
            onAnnule={() => setModifier(false)}
            onEnregistre={async () => {
              setModifier(false);
              await onChange(null, false);
            }}
          />
        ) : (
          lignes
        )}
        {offre && !modifier && <PartagerAnnonce annonce={a} train={train} />}
        {erreur && (
          <p className={s.erreur} role="alert">
            {erreur}
          </p>
        )}
        <h2 className={s.titreC}>
          {offre ? "Demandes de place" : "Places proposées"}
          {attente ? ` · ${attente} en attente` : ""}
        </h2>
        {a.recus.length === 0 && <p className={s.petit}>Personne pour l&apos;instant. Les voyageurs qui suivent ce train ont été prévenus.</p>}
        {a.recus.map((r) => (
          <div key={r.id} className={`${s.dem} ${r.statut === "envoyee" ? s.att : r.statut === "acceptee" ? s.convenu : ""}`}>
            <div className={s.cl}>
              <span className={`${s.p} ${teinte(r.prenom)}`} aria-hidden="true">
                {initiale(r.prenom)}
              </span>
              <div>
                <p className={s.quiNom}>{r.prenom}</p>
                <p className={s.det}>{ilYa(r.creeLe)}</p>
              </div>
              <span className={`${s.statut} ${r.statut === "envoyee" ? s.sAtt : r.statut === "acceptee" ? s.sOk : s.sNon}`}>
                {r.statut === "envoyee" ? "En attente" : r.statut === "acceptee" ? "C'est convenu" : "Refusée"}
              </span>
            </div>
            {r.statut === "envoyee" && (
              <>
                <p className={s.petit}>
                  {offre
                    ? `Si vous acceptez, ${r.prenom} reçoit votre numéro et l'adresse exacte du rendez-vous, et vous recevez le sien.`
                    : `Si vous acceptez, ${r.prenom} reçoit votre numéro, et vous recevez le sien.`}
                </p>
                <div className={s.g2}>
                  <button type="button" className={s.btnRef} disabled={enCours} onClick={() => repondre(r.id, "refuser")}>
                    Refuser
                  </button>
                  <button type="button" className={s.btn} disabled={enCours} onClick={() => repondre(r.id, "accepter")}>
                    Accepter
                  </button>
                </div>
              </>
            )}
            {r.statut === "acceptee" && r.telephone && (
              <>
                <div className={s.ligne}>
                  <span>Téléphone</span>
                  <b>{r.telephone}</b>
                </div>
                <BoutonsContact telephone={r.telephone} />
                <p className={s.petit}>
                  {r.prenom} a reçu un e-mail : votre numéro{offre ? " et l'adresse du rendez-vous sont" : " est"} dans son application.
                </p>
                <button
                  type="button"
                  className={s.danger}
                  disabled={enCours}
                  onClick={() => confirm(`Annuler le trajet avec ${r.prenom} ? Un e-mail le préviendra.`) && repondre(r.id, "annuler")}
                >
                  Annuler ce trajet avec {r.prenom}
                </button>
              </>
            )}
            {r.statut === "refusee" && <p className={s.petit}>Un e-mail a prévenu {r.prenom}.</p>}
          </div>
        ))}
        {offre && !modifier && (
          <button type="button" className={s.btn2} onClick={() => setModifier(true)}>
            Modifier
          </button>
        )}
        <button
          type="button"
          className={s.danger}
          disabled={enCours}
          onClick={() =>
            confirm(acceptes ? "Retirer votre annonce ? Les personnes acceptées seront prévenues par e-mail." : "Retirer votre annonce ?") &&
            faire(`/api/semur-montbard/annonces/${a.id}`, { method: "DELETE" }, `Annonce retirée.${acceptes ? " Les personnes acceptées sont prévenues par e-mail." : ""}`, true)
          }
        >
          {offre ? "Retirer mon annonce" : "Retirer ma demande"}
        </button>
      </div>
    );
  }

  const statut = a.monAccord?.statut;
  return (
    <div className={s.corps}>
      <button type="button" className={s.lien} onClick={onRetour}>
        ‹ Retour aux trajets
      </button>
      <div className={s.entete}>
        <span className={`${s.gros} ${teinte(a.auteur)}`} aria-hidden="true">
          {initiale(a.auteur)}
        </span>
        <div>
          <p className={s.bonj}>{dateLisible(a.jour)}</p>
          <h1 className={s.h}>{offre ? `${a.auteur} conduit` : `${a.auteur} cherche une place`}</h1>
        </div>
      </div>
      {lignes}
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      {statut === "acceptee" && a.contact ? (
        <div className={`${s.dem} ${s.convenu}`}>
          <p className={s.titreC}>C&apos;est convenu avec {a.contact.prenom}.</p>
          <div className={s.ligne}>
            <span>Téléphone</span>
            <b>{a.contact.telephone}</b>
          </div>
          {a.adresse && (
            <a className={s.lien} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.adresse)}`} target="_blank" rel="noreferrer">
              Ouvrir le lieu dans une carte ›
            </a>
          )}
          <BoutonsContact telephone={a.contact.telephone} />
          <button
            type="button"
            className={s.danger}
            disabled={enCours}
            onClick={() => confirm(`Annuler ? Un e-mail préviendra ${a.contact!.prenom}.`) && repondre(a.monAccord!.id, "annuler")}
          >
            {offre ? "Annuler ma place" : "Annuler ce trajet"}
          </button>
        </div>
      ) : statut === "envoyee" ? (
        <>
          <p className={s.ok}>
            {offre ? "Demande envoyée" : "Place proposée"}. En attente de la réponse de {a.auteur} : un e-mail vous préviendra.
            {offre ? " Son numéro et l'adresse du rendez-vous s'afficheront ici." : " Son numéro s'affichera ici."}
          </p>
          <button type="button" className={s.btn2} disabled={enCours} onClick={() => repondre(a.monAccord!.id, "annuler")}>
            {offre ? "Retirer ma demande" : "Retirer ma proposition"}
          </button>
        </>
      ) : offre && !a.restantes ? (
        <p className={s.petit}>Plus de place libre sur ce trajet.</p>
      ) : (
        <>
          {statut === "refusee" && <p className={s.petit}>{a.auteur} n&apos;a pas pu accepter votre précédente demande.</p>}
          <button type="button" className={s.btn} onClick={() => onAction({ type: "accord", annonceId: a.id })}>
            {offre ? "Demander une place" : "Proposer une place"}
          </button>
        </>
      )}
    </div>
  );
}

function ModifierAnnonce({
  annonce: a,
  versParis,
  acceptes,
  onAnnule,
  onEnregistre,
}: {
  annonce: VueAnnonce;
  versParis: boolean;
  acceptes: number;
  onAnnule: () => void;
  onEnregistre: () => Promise<void>;
}) {
  const [places, setPlaces] = useState(a.places ?? 1);
  const [depart, setDepart] = useState(a.depart ?? "");
  const [adresse, setAdresse] = useState(a.adresse ?? "");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel(`/api/semur-montbard/annonces/${a.id}`, { method: "PATCH", body: JSON.stringify({ places, depart, adresse }) });
      await onEnregistre();
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }
  return (
    <form className={s.carte} style={{ gap: 14 }} onSubmit={enregistrer}>
      <div>
        <p className={s.lab}>Places en tout</p>
        <div className={s.pas}>
          <button type="button" aria-label="Une place de moins" onClick={() => setPlaces(Math.max(1, acceptes, places - 1))}>
            −
          </button>
          <output aria-live="polite">{places}</output>
          <button type="button" aria-label="Une place de plus" onClick={() => setPlaces(Math.min(6, places + 1))}>
            +
          </button>
        </div>
      </div>
      <div>
        <label className={s.lab} htmlFor="m-heure">
          {versParis ? "Départ de Semur à" : "Rendez-vous à la gare de Montbard à"}
        </label>
        <input id="m-heure" className={s.champ} type="time" required value={depart} onChange={(e) => setDepart(e.target.value)} />
      </div>
      <div>
        <label className={s.lab} htmlFor="m-lieu">
          Lieu du rendez-vous
        </label>
        <input id="m-lieu" className={s.champ} required value={adresse} onChange={(e) => setAdresse(e.target.value)} />
      </div>
      {acceptes > 0 && <p className={s.petit}>Vos passagers acceptés sont prévenus par e-mail si l&apos;heure ou le lieu change.</p>}
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <div className={s.g2}>
        <button type="button" className={s.btnRef} onClick={onAnnule}>
          Annuler
        </button>
        <button type="submit" className={s.btn} disabled={enCours}>
          Enregistrer
        </button>
      </div>
    </form>
  );
}

/**
 * Partager une place proposée sur un groupe WhatsApp : le lien de l'annonce,
 * dont l'aperçu dit « 3 places pour le …, train de 07:05 ». Aucune API :
 * WhatsApp s'ouvre avec le message prérempli, on choisit le groupe.
 */
function PartagerAnnonce({ annonce: a, train }: { annonce: VueAnnonce; train: TrainDuJour }) {
  const [copie, setCopie] = useState(false);
  const t = trainParId(train.id);
  if (!t || !a.restantes) return null;
  const lien = location.origin + cheminAnnonce(a.id);
  const texte = messageWhatsApp(
    { train: t, periode: { depart: train.depart, arrivee: train.arrivee }, jour: a.jour, restantes: a.restantes, prenom: a.auteur, lieu: a.lieu },
    lien,
  );
  return (
    <div className={s.partage}>
      <a className={s.btnWa} href={lienWhatsApp(texte)} target="_blank" rel="noopener noreferrer">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z"
          />
        </svg>
        Partager sur WhatsApp
      </a>
      <button
        type="button"
        className={s.lien}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(lien);
            setCopie(true);
          } catch {
            prompt("Copiez le lien :", lien);
          }
        }}
      >
        {copie ? "Lien copié ✓" : "Copier le lien"}
      </button>
    </div>
  );
}

function BoutonsContact({ telephone }: { telephone: string }) {
  const intl = telephoneInternational(telephone);
  return (
    <div className={s.g2}>
      <a className={s.btn} href={`tel:${intl}`}>
        Appeler
      </a>
      <a className={s.btn2} href={`sms:${intl}`}>
        SMS
      </a>
    </div>
  );
}

// ── Profil ────────────────────────────────────────────────────────────────

function EcranProfil({
  compte,
  etat,
  onRetour,
  onChange,
  onSorti,
}: {
  compte: Compte;
  etat: Etat;
  onRetour: () => void;
  onChange: () => Promise<void>;
  onSorti: (toast: string) => Promise<void>;
}) {
  const [prenom, setPrenom] = useState(compte.prenom);
  const [telephone, setTelephone] = useState(compte.telephone);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const notif = compte.notifEmail;

  async function enregistrer(champs: { prenom: string; telephone: string; notifEmail: boolean }, ok: string) {
    setEnCours(true);
    setMessage(null);
    try {
      await appel("/api/semur-montbard/profil", { method: "PUT", body: JSON.stringify(champs) });
      await onChange();
      setMessage({ texte: ok, erreur: false });
    } catch (x) {
      setMessage({ texte: (x as Error).message, erreur: true });
    } finally {
      setEnCours(false);
    }
  }
  async function nePlusSuivre(trainId: string) {
    try {
      await appel("/api/semur-montbard/suivis", { method: "PUT", body: JSON.stringify({ trainId, suivre: false }) });
      await onChange();
    } catch (x) {
      setMessage({ texte: (x as Error).message, erreur: true });
    }
  }
  // Heures des trains suivis telles qu'elles s'appliquent aujourd'hui, dans l'ordre de la journée.
  const suivis = (etat.jours[0]?.trains ?? []).filter((t) => compte.trainsSuivis.includes(t.id));

  return (
    <div className={s.corps}>
      <button type="button" className={s.lien} onClick={onRetour}>
        ‹ Retour aux trajets
      </button>
      <div className={s.entete}>
        <span className={`${s.gros} ${teinte(compte.prenom)}`} aria-hidden="true">
          {initiale(compte.prenom)}
        </span>
        <div>
          <h1 className={s.h}>{compte.prenom}</h1>
          <p className={s.petit}>{compte.email}</p>
        </div>
      </div>
      <form
        className={s.carte}
        onSubmit={(e) => {
          e.preventDefault();
          void enregistrer({ prenom, telephone, notifEmail: notif }, "Enregistré.");
        }}
      >
        <h2 className={s.titreC}>Vous</h2>
        <div>
          <label className={s.lab} htmlFor="p-prenom">
            Prénom
          </label>
          <input id="p-prenom" className={s.champ} autoComplete="given-name" required maxLength={40} value={prenom} onChange={(e) => setPrenom(e.target.value)} />
        </div>
        <div>
          <label className={s.lab} htmlFor="p-tel">
            Téléphone
          </label>
          <input id="p-tel" className={s.champ} type="tel" autoComplete="tel" required value={telephone} onChange={(e) => setTelephone(e.target.value)} />
        </div>
        <div>
          <label className={s.lab} htmlFor="p-email">
            Adresse e-mail · vérifiée
          </label>
          <input id="p-email" className={`${s.champ} ${s.fixe}`} value={compte.email} readOnly />
        </div>
        <p className={s.petit}>Les autres voyageurs voient votre prénom. Votre numéro n&apos;est donné qu&apos;à la personne avec qui un trajet est convenu.</p>
        {message && (
          <p className={message.erreur ? s.erreur : s.ok} role={message.erreur ? "alert" : "status"}>
            {message.texte}
          </p>
        )}
        <button type="submit" className={s.btn} disabled={enCours}>
          Enregistrer
        </button>
      </form>
      <div className={s.carte}>
        <h2 className={s.titreC}>Trains suivis</h2>
        <p className={s.petit}>Un e-mail dès qu&apos;une place ou une demande apparaît sur l&apos;un d&apos;eux.</p>
        {suivis.map((t) => (
          <div key={t.id} className={s.trs}>
            <span className={s.hh} style={{ fontSize: 18 }}>
              {t.heure}
            </span>
            <span className={s.hd}>
              {t.sens === "aller" ? "Aller" : "Retour"} · {detailTrain(t)}
            </span>
            <button type="button" className={s.clocheI} aria-pressed="true" aria-label={`Ne plus suivre le train de ${t.heure}`} onClick={() => nePlusSuivre(t.id)}>
              <Cloche pleine />
            </button>
          </div>
        ))}
        {!suivis.length && <p style={{ margin: 0, fontWeight: 500, fontSize: 14, color: "#64748b" }}>Aucun train suivi.</p>}
        <p className={s.petit}>Pour suivre un autre train, touchez sa cloche dans les trajets.</p>
      </div>
      <div className={s.carte}>
        <div className={s.ligne}>
          <h2 className={s.titreC}>Me prévenir par e-mail</h2>
          <button
            type="button"
            className={s.interr}
            role="switch"
            aria-checked={notif}
            aria-label="Me prévenir par e-mail"
            disabled={enCours}
            onClick={() => void enregistrer({ prenom: compte.prenom, telephone: compte.telephone, notifEmail: !notif }, notif ? "Plus aucun e-mail." : "E-mails réactivés.")}
          >
            <i />
          </button>
        </div>
        <p className={s.petit}>
          {notif
            ? "Places et demandes sur vos trains suivis, réponses à vos demandes, changements d'horaire."
            : "Aucun e-mail. Vous verrez les nouveautés en ouvrant l'application."}
        </p>
      </div>
      <div className={s.carte}>
        <button
          type="button"
          className={s.btn2}
          onClick={async () => {
            await appel("/api/semur-montbard/connexion", { method: "DELETE" }).catch(() => null);
            await onSorti("Vous êtes déconnecté. Les trajets restent visibles.");
          }}
        >
          Se déconnecter
        </button>
        <button
          type="button"
          className={s.danger}
          onClick={async () => {
            if (!confirm("Supprimer votre compte, vos annonces et vos demandes ? C'est définitif.")) return;
            try {
              await appel("/api/semur-montbard/profil", { method: "DELETE" });
              await onSorti("Votre compte est supprimé.");
            } catch (x) {
              setMessage({ texte: (x as Error).message, erreur: true });
            }
          }}
        >
          Supprimer mon compte
        </button>
      </div>
      <div className={s.carte}>
        <h2 className={s.titreC}>Vos données</h2>
        <p className={s.petit}>
          Gardées : adresse e-mail, prénom, téléphone, trains suivis, annonces et demandes. Les autres voyageurs voient votre prénom ; votre téléphone, seulement la
          personne avec qui un trajet est convenu ; l&apos;adresse d&apos;un rendez-vous, seulement les passagers acceptés. Rien n&apos;est vendu ni partagé ailleurs.
        </p>
      </div>
    </div>
  );
}

// ── Changement d'horaire d'un train suivi ─────────────────────────────────

function ChangementsHoraires({ aujourdhui, compte }: { aujourdhui: string; compte: Compte }) {
  const cle = "getgents:semur-montbard:changementsVus";
  const [vus, setVus] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      setVus(JSON.parse(lireLocal(cle) ?? "[]"));
    } catch {
      setVus([]);
    }
  }, []);
  if (!vus) return null;
  const changements = TRAINS.flatMap((t) =>
    t.periodes
      .map((p, i) => ({ t, p, avant: t.periodes[i - 1] }))
      .filter(({ p }) => p.du && p.du >= aujourdhui && p.du <= ajouterJours(aujourdhui, 21))
      .filter(({ t }) => compte.trainsSuivis.includes(t.id))
  ).filter(({ t, p }) => !vus.includes(`${t.id}@${p.du}`));
  return (
    <>
      {changements.map(({ t, p, avant }) => (
        <div key={`${t.id}@${p.du}`} className={s.info}>
          <b>Changement d&apos;horaire à partir du {dateLisible(p.du!)}</b>
          <span>
            {avant
              ? `Le train ${t.sens === "aller" ? `${avant.depart} Montbard → ${avant.arrivee} Paris` : `${avant.depart} Paris → ${avant.arrivee} Montbard`} devient `
              : "Nouveau train : "}
            <strong>{libelleComplet(trainParId(t.id)!, p.du!)}</strong>. Les annonces sur ce train suivent le nouvel horaire.
          </span>
          <button
            type="button"
            className={s.btn2}
            style={{ alignSelf: "flex-start", width: "auto" }}
            onClick={() => {
              const n = [...vus, `${t.id}@${p.du}`];
              setVus(n);
              ecrireLocal(cle, JSON.stringify(n));
            }}
          >
            J&apos;ai compris
          </button>
        </div>
      ))}
    </>
  );
}
