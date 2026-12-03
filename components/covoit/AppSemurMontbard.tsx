"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import s from "./semurMontbard.module.css";
import {
  ajouterJours,
  dateLisible,
  JOURS_COURTS,
  jourSemaine,
  libelleComplet,
  periodeLe,
  TRAINS,
  trainParId,
  heureMontbard,
} from "@/lib/covoit/horaires";
import {
  telephoneInternational,
  type Carburant,
  type Compte,
  type Frequence,
  type Role,
  type Rythme,
  type Sorte,
  type VueAnnonce,
} from "@/lib/covoit/regles";

/**
 * Semur-Montbard — l'application des voyageurs (maquette validée le 03/12 ;
 * habillage « Clair et vivant », proposition B, choisi le 03/12).
 * Un seul écran de téléphone, sans fioriture : accueil « L'horizon »,
 * inscription (code e-mail puis mot de passe), connexion par mot de passe,
 * profil, trajets par train, publier, et l'échange des numéros après accord.
 */

interface TrainDuJour {
  id: string;
  sens: "aller" | "retour";
  depart: string;
  arrivee: string;
  heureMontbard: string;
  annonces: VueAnnonce[];
}
interface Jour {
  jour: string;
  places: number;
  cherchent: number;
  moi: boolean;
  trains: TrainDuJour[];
}
interface Etat {
  compte: Compte;
  aujourdhui?: string;
  jours?: Jour[];
}
interface Infos {
  route: { niveau: "alerte" | "rien"; texte: string } | null;
  carburant: {
    nom: string;
    meilleure: { nom: string; prix: string };
    stations: { nom: string; prix: string | null }[];
    maj: string | null;
  } | null;
}

type Ecran = "trajets" | "publier" | "profil";

async function appel<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const corps = (await r.json().catch(() => ({}))) as T & { erreur?: string };
  if (!r.ok)
    throw Object.assign(new Error(corps.erreur ?? "Une erreur est survenue."), {
      status: r.status,
    });
  return corps;
}

export default function AppSemurMontbard({ connecte }: { connecte: boolean }) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [charge, setCharge] = useState(connecte);
  const [ecran, setEcran] = useState<Ecran>("trajets");
  const [sorteVoulue, setSorteVoulue] = useState<Sorte | null>(null);
  const [erreurGenerale, setErreurGenerale] = useState<string | null>(null);

  const recharger = useCallback(async () => {
    try {
      setEtat(await appel<Etat>("/api/semur-montbard/etat"));
      setErreurGenerale(null);
    } catch (e) {
      if ((e as { status?: number }).status === 401) setEtat(null);
      else setErreurGenerale((e as Error).message);
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    if (connecte) void recharger();
  }, [connecte, recharger]);

  // Revenir sur l'onglet relit les trajets : une réponse a pu arriver entre-temps.
  useEffect(() => {
    const f = () => {
      if (document.visibilityState === "visible" && etat?.compte.complet)
        void recharger();
    };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [etat?.compte.complet, recharger]);

  const compte = etat?.compte ?? null;
  const sansMotDePasse = compte && !compte.aMotDePasse;
  const profilIncomplet = compte && !compte.complet;
  const pret = compte?.complet && compte.aMotDePasse;

  if (!charge && !compte)
    return (
      <div className={s.page}>
        <div className={s.app}>
          {erreurGenerale && (
            <p className={s.erreur} role="alert">
              {erreurGenerale}
            </p>
          )}
          <Acces onConnecte={recharger} />
        </div>
      </div>
    );

  return (
    <div className={s.page}>
      <div className={s.app}>
        <header className={s.entete}>
          <span className={s.marque}>
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#166534"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 17h14v-5l-2-5H7l-2 5z" />
              <circle cx="8" cy="17" r="2" />
              <circle cx="16" cy="17" r="2" />
            </svg>
            Semur ⇄ Montbard
          </span>
          {pret && (
            <button
              type="button"
              className={s.qui}
              aria-label={`Profil de ${compte.prenom}`}
              onClick={() => {
                setSorteVoulue(null);
                setEcran("profil");
              }}
            >
              {compte.prenom.slice(0, 2).toUpperCase()}
            </button>
          )}
        </header>

        <main className={s.contenu}>
          {erreurGenerale && (
            <p className={s.erreur} role="alert">
              {erreurGenerale}
            </p>
          )}
          {charge ? (
            <p className={s.petit}>Chargement…</p>
          ) : !compte ? null : sansMotDePasse ? (
            <CompteForm compte={compte} onEnregistre={recharger} />
          ) : profilIncomplet || ecran === "profil" ? (
            <ProfilForm
              compte={compte}
              premier={!!profilIncomplet}
              onEnregistre={async () => {
                setEcran("trajets");
                await recharger();
              }}
              onSorti={() => setEtat(null)}
            />
          ) : ecran === "publier" ? (
            <Publier
              aujourdhui={etat!.aujourdhui!}
              compte={compte}
              sorteInitiale={sorteVoulue}
              onPublie={async () => {
                setEcran("trajets");
                await recharger();
              }}
              onAnnule={() => setEcran("trajets")}
            />
          ) : (
            <Trajets
              etat={etat!}
              onChange={recharger}
              onPublier={(sorte) => {
                setSorteVoulue(sorte);
                setEcran("publier");
              }}
            />
          )}
        </main>

        {pret && (
          <nav className={s.nav} aria-label="Navigation">
            {(
              [
                ["trajets", "Trajets"],
                ["publier", "Publier"],
                ["profil", "Profil"],
              ] as [Ecran, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={s.onglet}
                aria-current={ecran === id ? "page" : undefined}
                onClick={() => {
                  setSorteVoulue(null);
                  setEcran(id);
                }}
              >
                <IconeOnglet ecran={id} />
                {label}
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

function IconeOnglet({ ecran }: { ecran: Ecran }) {
  const p = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (ecran === "trajets")
    return (
      <svg {...p}>
        <rect x="3" y="4" width="18" height="17" rx="3" />
        <path d="M3 9h18M8 2v4M16 2v4" />
      </svg>
    );
  if (ecran === "publier")
    return (
      <svg {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    );
  return (
    <svg {...p}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  );
}

/** Couleur d'avatar stable pour un prénom (6 teintes, toutes ≥ 4,5:1). */
function teinte(nom: string): string {
  let h = 0;
  for (const ch of nom.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return s[`av${h % 6}`];
}

// ── Accueil, inscription, connexion ───────────────────────────────────────

/** L'horizon : Semur (tours de l'Orle d'Or, collégiale, pont Joly) → Montbard (tour de l'Aubespin, parc Buffon, TGV). */
function DessinHorizon() {
  return (
    <svg className={s.accueilDessin} viewBox="0 0 390 230" aria-hidden="true">
      <path
        d="M0 230 L0 150 Q40 132 70 128 L118 128 Q150 132 170 150 Q210 178 260 176 Q320 172 390 160 L390 230 Z"
        fill="#DCE7E2"
      />
      <g fill="#166534">
        <rect x="30" y="86" width="20" height="44" />
        <path d="M28 86 L40 70 L52 86 Z" />
        <rect x="58" y="96" width="16" height="34" />
        <path d="M56 96 L66 84 L76 96 Z" />
        <rect x="82" y="92" width="18" height="38" />
        <path d="M80 92 L91 78 L102 92 Z" />
        <rect x="114" y="74" width="10" height="56" />
        <path d="M112 74 L119 40 L126 74 Z" />
      </g>
      <path d="M120 178 L230 178" stroke="#166534" strokeWidth="5" />
      <path
        d="M132 178 Q147 160 162 178 M166 178 Q181 160 196 178 M200 178 Q215 160 230 178"
        fill="none"
        stroke="#166534"
        strokeWidth="3"
      />
      <path
        d="M110 196 Q190 186 250 196"
        stroke="#93C5FD"
        strokeWidth="3"
        fill="none"
      />
      <path
        d="M232 174 Q290 150 330 128"
        stroke="#D97706"
        strokeWidth="3"
        strokeDasharray="7 7"
        fill="none"
      />
      <g fill="#14532D">
        <rect x="334" y="78" width="20" height="54" />
        <rect x="332" y="74" width="24" height="6" />
        <circle cx="370" cy="118" r="14" />
        <circle cx="318" cy="124" r="10" />
      </g>
      <path
        d="M250 214 L382 214 Q390 214 386 206 L372 200 L250 200 Z"
        fill="#0F172A"
      />
      <rect x="258" y="203" width="90" height="4" fill="#fff" />
    </svg>
  );
}

function ChampMdp({
  id,
  label,
  valeur,
  onChange,
  autoComplete,
}: {
  id: string;
  label: string;
  valeur: string;
  onChange: (v: string) => void;
  autoComplete: string;
}) {
  const [voir, setVoir] = useState(false);
  return (
    <div>
      <label className={s.lab} htmlFor={id}>
        {label}
      </label>
      <div className={s.mdp}>
        <input
          id={id}
          className={s.champ}
          type={voir ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          required
          value={valeur}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className={s.voir}
          aria-pressed={voir}
          aria-controls={id}
          onClick={() => setVoir(!voir)}
        >
          {voir ? "Masquer" : "Afficher"}
        </button>
      </div>
    </div>
  );
}

const colonne = { display: "flex", flexDirection: "column", gap: 16 } as const;

type Mode = "accueil" | "connexion" | "inscription" | "oubli";

/**
 * Tout ce qui précède la connexion. Inscription et oubli passent par le même
 * code e-mail ; si l'adresse a déjà un mot de passe, le code mène à « nouveau
 * mot de passe » (et une inscription sur une adresse connue le dit).
 */
function Acces({ onConnecte }: { onConnecte: () => Promise<void> }) {
  const [mode, setMode] = useState<Mode>("accueil");
  const [email, setEmail] = useState("");

  if (mode === "accueil")
    return (
      <div className={s.accueil}>
        <div className={s.accueilHaut}>Semur ⇄ Montbard</div>
        <h1 className={s.accueilTitre}>
          Ensemble
          <br />
          jusqu&apos;au <span>TGV</span>.
        </h1>
        <p className={s.accueilSous}>
          Le covoiturage des voyageurs de Semur-en-Auxois vers la gare de
          Montbard.
        </p>
        <DessinHorizon />
        <div className={s.accueilLegende}>
          <span>Semur-en-Auxois</span>
          <span>Montbard</span>
        </div>
        <div className={s.accueilBas}>
          <button
            type="button"
            className={s.btn}
            onClick={() => setMode("connexion")}
          >
            Se connecter
          </button>
          <button
            type="button"
            className={s.btn2}
            onClick={() => setMode("inscription")}
          >
            Créer un compte
          </button>
        </div>
      </div>
    );

  return (
    <>
      <header className={s.entete}>
        <span className={s.marque}>
          <button
            type="button"
            className={s.retour}
            aria-label="Retour à l'accueil"
            onClick={() => setMode("accueil")}
          >
            ‹
          </button>
          Semur ⇄ Montbard
        </span>
      </header>
      <main className={s.contenu}>
        {mode === "connexion" ? (
          <ConnexionMdp
            email={email}
            setEmail={setEmail}
            onConnecte={onConnecte}
            onMode={setMode}
          />
        ) : (
          <ParCode
            key={mode}
            mode={mode}
            email={email}
            setEmail={setEmail}
            onConnecte={onConnecte}
            onMode={setMode}
          />
        )}
      </main>
    </>
  );
}

function ConnexionMdp({
  email,
  setEmail,
  onConnecte,
  onMode,
}: {
  email: string;
  setEmail: (v: string) => void;
  onConnecte: () => Promise<void>;
  onMode: (m: Mode) => void;
}) {
  const [mdp, setMdp] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function valider(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/connexion/mot-de-passe", {
        method: "POST",
        body: JSON.stringify({ email, motDePasse: mdp }),
      });
      await onConnecte();
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={valider} style={colonne}>
      <h1 className={s.h1}>Se connecter</h1>
      <div>
        <label className={s.lab} htmlFor="sm-email">
          Adresse e-mail
        </label>
        <input
          id="sm-email"
          className={s.champ}
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <ChampMdp
        id="sm-mdp"
        label="Mot de passe"
        valeur={mdp}
        onChange={setMdp}
        autoComplete="current-password"
      />
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className={s.btn} disabled={enCours}>
        {enCours ? "Connexion…" : "Se connecter"}
      </button>
      <button
        type="button"
        className={s.lien}
        onClick={() => onMode("oubli")}
        style={{ marginTop: -8 }}
      >
        Mot de passe oublié ?
      </button>
      <p className={s.petit}>
        Vous vous connectiez jusqu&apos;ici avec un code reçu par e-mail ?
        Choisissez « Mot de passe oublié » : un code vous permettra d&apos;en
        créer un.
      </p>
      <div
        className={s.carte}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <span className={s.petit} style={{ margin: 0 }}>
          Pas encore de compte ?
        </span>
        <button
          type="button"
          className={s.lien}
          onClick={() => onMode("inscription")}
          style={{ alignSelf: "center" }}
        >
          Créer un compte
        </button>
      </div>
    </form>
  );
}

/** Inscription ou oubli : e-mail → code → (adresse connue) nouveau mot de passe. */
function ParCode({
  mode,
  email,
  setEmail,
  onConnecte,
  onMode,
}: {
  mode: "inscription" | "oubli";
  email: string;
  setEmail: (v: string) => void;
  onConnecte: () => Promise<void>;
  onMode: (m: Mode) => void;
}) {
  const [etape, setEtape] = useState<"email" | "code" | "mdp">("email");
  const [code, setCode] = useState("");
  const [site, setSite] = useState("");
  const [mdp, setMdp] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const inscription = mode === "inscription";

  async function demanderCode(e?: React.FormEvent) {
    e?.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/code", {
        method: "POST",
        body: JSON.stringify({ email, site }),
      });
      setEtape("code");
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnCours(false);
    }
  }

  async function validerCode(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      const r = await appel<{ aMotDePasse: boolean }>(
        "/api/semur-montbard/connexion",
        { method: "POST", body: JSON.stringify({ email, code }) },
      );
      // Sans mot de passe (nouveau compte, ou compte d'avant) : l'application demande prénom, nom, mot de passe.
      if (!r.aMotDePasse) return void (await onConnecte());
      setEtape("mdp");
      setEnCours(false);
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }

  async function nouveauMdp(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/compte", {
        method: "PUT",
        body: JSON.stringify({ motDePasse: mdp }),
      });
      await onConnecte();
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }

  if (etape === "email")
    return (
      <form onSubmit={demanderCode} style={colonne}>
        <h1 className={s.h1}>
          {inscription ? "Créer un compte" : "Mot de passe oublié"}
        </h1>
        <p className={s.p}>
          {inscription
            ? "Un code à 6 chiffres va vous être envoyé pour vérifier votre adresse."
            : "Un code à 6 chiffres va vous être envoyé ; vous choisirez ensuite un nouveau mot de passe."}
        </p>
        <div>
          <label className={s.lab} htmlFor="sm-email">
            Adresse e-mail
          </label>
          <input
            id="sm-email"
            className={s.champ}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className={s.piege} aria-hidden="true">
          <label htmlFor="sm-site">Site</label>
          <input
            id="sm-site"
            tabIndex={-1}
            autoComplete="off"
            value={site}
            onChange={(e) => setSite(e.target.value)}
          />
        </div>
        {erreur && (
          <p className={s.erreur} role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className={s.btn} disabled={enCours}>
          {enCours ? "Envoi…" : "Recevoir un code"}
        </button>
        <button
          type="button"
          className={s.lien}
          onClick={() => onMode("connexion")}
        >
          {inscription ? "J'ai déjà un compte" : "Retour à la connexion"}
        </button>
      </form>
    );

  if (etape === "code")
    return (
      <form onSubmit={validerCode} style={colonne}>
        <h1 className={s.h1}>Saisissez le code</h1>
        <p className={s.p}>
          Envoyé à {email}. Valable 10 minutes. Pensez à regarder dans les
          indésirables.
        </p>
        <div>
          <label className={s.lab} htmlFor="sm-code">
            Code à 6 chiffres
          </label>
          <input
            id="sm-code"
            className={s.champ}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            style={{
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: "0.2em",
              textAlign: "center",
            }}
          />
        </div>
        {erreur && (
          <p className={s.erreur} role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className={s.btn} disabled={enCours}>
          {enCours ? "Vérification…" : "Valider"}
        </button>
        <div className={s.grille2}>
          <button
            type="button"
            className={s.btn2}
            onClick={() => demanderCode()}
            disabled={enCours}
          >
            Renvoyer un code
          </button>
          <button
            type="button"
            className={s.btn2}
            onClick={() => setEtape("email")}
            disabled={enCours}
          >
            Changer d&apos;adresse
          </button>
        </div>
      </form>
    );

  return (
    <form onSubmit={nouveauMdp} style={colonne}>
      <h1 className={s.h1}>Nouveau mot de passe</h1>
      {inscription && (
        <p className={s.info}>
          Vous aviez déjà un compte avec cette adresse : choisissez simplement
          un nouveau mot de passe.
        </p>
      )}
      <p className={s.p}>
        Pour {email}. Vos autres appareils seront déconnectés.
      </p>
      <ChampMdp
        id="sm-mdp-neuf"
        label="Nouveau mot de passe"
        valeur={mdp}
        onChange={setMdp}
        autoComplete="new-password"
      />
      <p className={s.petit} style={{ marginTop: -10 }}>
        8 caractères au moins.
      </p>
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className={s.btn} disabled={enCours}>
        {enCours ? "Enregistrement…" : "Enregistrer et continuer"}
      </button>
    </form>
  );
}

/**
 * Connecté sans mot de passe : nouveau compte (après le code) ou compte
 * d'avant le mot de passe. Prénom, nom, mot de passe — l'adresse est déjà
 * vérifiée. Ensuite seulement, le profil de voyage.
 */
function CompteForm({
  compte,
  onEnregistre,
}: {
  compte: Compte;
  onEnregistre: () => Promise<void>;
}) {
  const [prenom, setPrenom] = useState(compte.prenom);
  const [nom, setNom] = useState(compte.nom);
  const [mdp, setMdp] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const ancien = compte.complet;

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/compte", {
        method: "PUT",
        body: JSON.stringify({ prenom, nom, motDePasse: mdp }),
      });
      await onEnregistre();
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={enregistrer} style={colonne}>
      <h1 className={s.h1}>
        {ancien ? "Choisissez un mot de passe" : "Votre compte"}
      </h1>
      {ancien && (
        <p className={s.p}>
          Désormais, on se connecte avec son adresse e-mail et un mot de passe.
          Plus besoin d&apos;attendre un code.
        </p>
      )}
      <div>
        <p className={s.lab}>Adresse e-mail</p>
        <p
          style={{
            margin: 0,
            display: "flex",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
            {compte.email}
          </span>
          <span className={s.verifie}>✓ vérifiée</span>
        </p>
      </div>
      <div className={s.grille2}>
        <div>
          <label className={s.lab} htmlFor="sm-prenom">
            Prénom
          </label>
          <input
            id="sm-prenom"
            className={s.champ}
            autoComplete="given-name"
            required
            maxLength={40}
            value={prenom}
            onChange={(e) => setPrenom(e.target.value)}
          />
        </div>
        <div>
          <label className={s.lab} htmlFor="sm-nom">
            Nom
          </label>
          <input
            id="sm-nom"
            className={s.champ}
            autoComplete="family-name"
            required
            maxLength={60}
            value={nom}
            onChange={(e) => setNom(e.target.value)}
          />
        </div>
      </div>
      <p className={s.petit} style={{ marginTop: -10 }}>
        Les autres voyageurs ne voient que votre prénom.
      </p>
      {/* Champ caché : les gestionnaires de mots de passe rangent le mot de passe avec la bonne adresse. */}
      <input
        type="email"
        autoComplete="username"
        value={compte.email}
        readOnly
        hidden
      />
      <ChampMdp
        id="sm-mdp-neuf"
        label="Mot de passe"
        valeur={mdp}
        onChange={setMdp}
        autoComplete="new-password"
      />
      <p className={s.petit} style={{ marginTop: -10 }}>
        8 caractères au moins.
      </p>
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className={s.btn} disabled={enCours}>
        {enCours ? "Enregistrement…" : ancien ? "Enregistrer" : "Continuer"}
      </button>
    </form>
  );
}

/** Carte « Compte » du profil : identité, mot de passe, déconnexion, suppression. */
function CarteCompte({
  compte,
  onSorti,
}: {
  compte: Compte;
  onSorti: () => void;
}) {
  const [changer, setChanger] = useState(false);
  const [actuel, setActuel] = useState("");
  const [neuf, setNeuf] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);

  async function changerMdp() {
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/compte", {
        method: "PUT",
        body: JSON.stringify({ motDePasse: neuf, motDePasseActuel: actuel }),
      });
      setChanger(false);
      setActuel("");
      setNeuf("");
      setFait(true);
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnCours(false);
    }
  }

  async function sortir(supprimer: boolean) {
    setEnCours(true);
    try {
      await appel(
        supprimer
          ? "/api/semur-montbard/profil"
          : "/api/semur-montbard/connexion",
        { method: "DELETE" },
      );
      onSorti();
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }

  return (
    <div
      className={s.carte}
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
    >
      <p className={s.titreLigne}>Compte</p>
      <div>
        <p style={{ margin: 0, fontWeight: 700 }}>
          {compte.prenom} {compte.nom}
        </p>
        <p className={s.petit} style={{ margin: 0, overflowWrap: "anywhere" }}>
          {compte.email}
        </p>
      </div>
      {fait && (
        <p className={s.ok} role="status">
          Mot de passe changé. Vos autres appareils sont déconnectés.
        </p>
      )}
      {changer ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <input
            type="email"
            autoComplete="username"
            value={compte.email}
            readOnly
            hidden
          />
          <ChampMdp
            id="sm-mdp-actuel"
            label="Mot de passe actuel"
            valeur={actuel}
            onChange={setActuel}
            autoComplete="current-password"
          />
          <ChampMdp
            id="sm-mdp-change"
            label="Nouveau mot de passe (8 caractères au moins)"
            valeur={neuf}
            onChange={setNeuf}
            autoComplete="new-password"
          />
          <div className={s.grille2}>
            <button
              type="button"
              className={s.btn}
              onClick={changerMdp}
              disabled={enCours || !actuel || !neuf}
              data-action="changer-mdp"
            >
              Enregistrer
            </button>
            <button
              type="button"
              className={s.btn2}
              onClick={() => {
                setChanger(false);
                setErreur(null);
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={s.btn2}
          onClick={() => {
            setChanger(true);
            setFait(false);
          }}
          disabled={enCours}
        >
          Changer le mot de passe
        </button>
      )}
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <button
        type="button"
        className={s.btn2}
        onClick={() => sortir(false)}
        disabled={enCours}
      >
        Se déconnecter
      </button>
      {confirmerSuppression ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p className={s.petit}>
            Votre compte, vos annonces et vos trajets convenus seront supprimés.
            C&apos;est définitif.
          </p>
          <div className={s.grille2}>
            <button
              type="button"
              className={`${s.btn2} ${s.danger}`}
              onClick={() => sortir(true)}
              disabled={enCours}
            >
              Supprimer
            </button>
            <button
              type="button"
              className={s.btn2}
              onClick={() => setConfirmerSuppression(false)}
            >
              Garder
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`${s.btn2} ${s.danger}`}
          onClick={() => setConfirmerSuppression(true)}
          disabled={enCours}
        >
          Supprimer mon compte
        </button>
      )}
    </div>
  );
}

// ── Profil ────────────────────────────────────────────────────────────────

function Choix<T extends string>({
  options,
  valeur,
  onChange,
  colonnes = 2,
}: {
  options: [T, string][];
  valeur: T | null;
  onChange: (v: T) => void;
  colonnes?: 2 | 3;
}) {
  return (
    <div className={colonnes === 3 ? s.grille3 : s.grille2}>
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={s.choix}
          aria-pressed={valeur === id}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function ProfilForm({
  compte,
  premier,
  onEnregistre,
  onSorti,
}: {
  compte: Compte;
  premier: boolean;
  onEnregistre: () => Promise<void>;
  onSorti: () => void;
}) {
  const [prenom, setPrenom] = useState(compte.prenom);
  const [telephone, setTelephone] = useState(compte.telephone);
  const [frequence, setFrequence] = useState<Frequence>(compte.frequence);
  const [rythme, setRythme] = useState<Rythme>(compte.rythme ?? "fixes");
  const [jours, setJours] = useState<number[]>(compte.jours);
  const [role, setRole] = useState<Role>(compte.role);
  const [trainAller, setTrainAller] = useState(compte.trainAller ?? "");
  const [trainRetour, setTrainRetour] = useState(compte.trainRetour ?? "");
  const [carburant, setCarburant] = useState<Carburant>(compte.carburant);
  const [notifEmail, setNotifEmail] = useState(compte.notifEmail);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const reference = useMemo(() => new Date().toISOString().slice(0, 10), []);

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/profil", {
        method: "PUT",
        body: JSON.stringify({
          prenom,
          telephone,
          frequence,
          rythme,
          jours,
          role,
          trainAller,
          trainRetour,
          carburant,
          notifEmail,
        }),
      });
      await onEnregistre();
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnCours(false);
    }
  }

  const trains = (sens: "aller" | "retour") =>
    TRAINS.filter((t) => t.sens === sens).map(
      (t) => [t.id, libelleComplet(t, reference)] as const,
    );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <form
        onSubmit={enregistrer}
        style={{ display: "flex", flexDirection: "column", gap: 18 }}
      >
        <h1 className={s.h1}>{premier ? "Votre profil" : "Profil"}</h1>
        <div className={s.grille2}>
          <div>
            <label className={s.lab} htmlFor="sm-prenom">
              Prénom
            </label>
            <input
              id="sm-prenom"
              className={s.champ}
              autoComplete="given-name"
              required
              maxLength={40}
              value={prenom}
              onChange={(e) => setPrenom(e.target.value)}
            />
          </div>
          <div>
            <label className={s.lab} htmlFor="sm-tel">
              Téléphone
            </label>
            <input
              id="sm-tel"
              className={s.champ}
              type="tel"
              autoComplete="tel"
              required
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
            />
          </div>
        </div>
        <p className={s.petit} style={{ marginTop: -10 }}>
          Votre numéro n&apos;est montré qu&apos;à la personne avec qui vous
          avez convenu d&apos;un trajet.
        </p>

        <div>
          <p className={s.lab}>Vous voyagez</p>
          <Choix
            options={[
              ["occasionnel", "Occasionnellement"],
              ["regulier", "Régulièrement"],
            ]}
            valeur={frequence}
            onChange={setFrequence}
          />
        </div>

        {frequence === "regulier" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <p className={s.lab}>Vos jours</p>
              <Choix
                options={[
                  ["fixes", "Jours fixes"],
                  ["variables", "Jours variables"],
                ]}
                valeur={rythme}
                onChange={setRythme}
              />
            </div>
            {rythme === "fixes" ? (
              <div className={s.grille7}>
                {JOURS_COURTS.map((label, i) => {
                  const j = i + 1;
                  const on = jours.includes(j);
                  return (
                    <button
                      key={j}
                      type="button"
                      className={s.choix}
                      aria-pressed={on}
                      onClick={() =>
                        setJours(
                          on ? jours.filter((x) => x !== j) : [...jours, j],
                        )
                      }
                      style={{ fontSize: 12, padding: 0 }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className={s.petit}>
                Vous serez prévenu des trajets de vos trains habituels, tous les
                jours.
              </p>
            )}
          </div>
        )}

        <div>
          <p className={s.lab}>Vous êtes</p>
          <Choix
            options={[
              ["conducteur", "Conducteur"],
              ["passager", "Passager"],
              ["les2", "Les deux"],
            ]}
            valeur={role}
            onChange={setRole}
            colonnes={3}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p className={s.lab} style={{ margin: 0 }}>
            Vos trains habituels (gare de Montbard)
          </p>
          <div>
            <label
              className={s.petit}
              htmlFor="sm-aller"
              style={{ display: "block", marginBottom: 4 }}
            >
              Aller vers Paris
            </label>
            <select
              id="sm-aller"
              className={s.champ}
              value={trainAller}
              onChange={(e) => setTrainAller(e.target.value)}
            >
              <option value="">Aucun en particulier</option>
              {trains("aller").map(([id, l]) => (
                <option key={id} value={id}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              className={s.petit}
              htmlFor="sm-retour"
              style={{ display: "block", marginBottom: 4 }}
            >
              Retour de Paris
            </label>
            <select
              id="sm-retour"
              className={s.champ}
              value={trainRetour}
              onChange={(e) => setTrainRetour(e.target.value)}
            >
              <option value="">Aucun en particulier</option>
              {trains("retour").map(([id, l]) => (
                <option key={id} value={id}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <p className={s.lab}>Votre carburant</p>
          <Choix
            options={[
              ["gazole", "Gazole"],
              ["e10", "SP95-E10"],
              ["sp98", "SP98"],
              ["electrique", "Électrique"],
            ]}
            valeur={carburant}
            onChange={setCarburant}
          />
        </div>

        <div>
          <p className={s.lab}>Me prévenir par e-mail</p>
          <Choix
            options={[
              ["oui", "Oui"],
              ["non", "Non"],
            ]}
            valeur={notifEmail ? "oui" : "non"}
            onChange={(v) => setNotifEmail(v === "oui")}
          />
          <p className={s.petit} style={{ marginTop: 6 }}>
            Nouvelle place ou demande sur vos trains, réponse à vos demandes,
            changement d&apos;horaire. Les notifications sur le téléphone
            arrivent bientôt.
          </p>
        </div>

        {erreur && (
          <p className={s.erreur} role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className={s.btn} disabled={enCours}>
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>

      {!premier && <CarteCompte compte={compte} onSorti={onSorti} />}

      <div
        className={s.carte}
        style={{ display: "flex", flexDirection: "column", gap: 8 }}
      >
        <p className={s.titreLigne}>Vos données</p>
        <p className={s.petit}>
          Gardées : adresse e-mail, prénom et nom, mot de passe (sous une forme
          qui ne permet pas de le relire), téléphone, habitudes de trajet,
          annonces. Les autres voyageurs voient votre prénom, jamais votre nom ;
          votre téléphone, seulement la personne avec qui un trajet est convenu,
          et l&apos;adresse d&apos;un rendez-vous, seulement les passagers
          acceptés. Rien n&apos;est vendu ni partagé ailleurs.
        </p>
      </div>
    </div>
  );
}

// ── Trajets ───────────────────────────────────────────────────────────────

function libelleJour(jour: string, aujourdhui: string): string {
  if (jour === aujourdhui) return "Aujourd'hui";
  if (jour === ajouterJours(aujourdhui, 1)) return "Demain";
  return dateLisible(jour);
}

function Trajets({
  etat,
  onChange,
  onPublier,
}: {
  etat: Etat;
  onChange: () => Promise<void>;
  onPublier: (sorte: Sorte) => void;
}) {
  const jours = etat.jours ?? [];
  const aujourdhui = etat.aujourdhui!;
  const [vue, setVue] = useState<"jour" | "semaine">("jour");
  const [choisi, setChoisi] = useState(ajouterJours(aujourdhui, 1));
  const [ouverte, setOuverte] = useState<string | null>(null);
  const jour = jours.find((j) => j.jour === choisi) ?? jours[0];
  const annonce = ouverte
    ? jour?.trains.flatMap((t) => t.annonces).find((a) => a.id === ouverte)
    : null;

  if (annonce)
    return (
      <DetailAnnonce
        annonce={annonce}
        compte={etat.compte}
        aujourdhui={aujourdhui}
        onRetour={() => setOuverte(null)}
        onChange={async (fermer) => {
          await onChange();
          if (fermer) setOuverte(null);
        }}
      />
    );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <ChangementsHoraires aujourdhui={aujourdhui} compte={etat.compte} />
      <BandeauRoute
        jour={
          choisi <= ajouterJours(aujourdhui, 2)
            ? choisi
            : ajouterJours(aujourdhui, 1)
        }
        carburant={etat.compte.carburant}
      />

      <div className={s.segments}>
        <button
          type="button"
          className={s.choix}
          aria-pressed={vue === "jour"}
          onClick={() => setVue("jour")}
        >
          Par jour
        </button>
        <button
          type="button"
          className={s.choix}
          aria-pressed={vue === "semaine"}
          onClick={() => setVue("semaine")}
        >
          Cette semaine
        </button>
      </div>

      {vue === "jour" && jour ? (
        <>
          <div className={s.jours} role="group" aria-label="Jour">
            {jours.map((j) => (
              <button
                key={j.jour}
                type="button"
                className={s.jour}
                aria-pressed={j.jour === choisi}
                aria-label={`${libelleJour(j.jour, aujourdhui)}${j.places + j.cherchent > 0 ? " — des annonces" : ""}`}
                onClick={() => setChoisi(j.jour)}
              >
                {j.jour === aujourdhui
                  ? "Auj."
                  : JOURS_COURTS[jourSemaine(j.jour) - 1]}
                <b>{+j.jour.slice(8)}</b>
                {j.places + j.cherchent > 0 && (
                  <i className={s.point} aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
          {(() => {
            const actifs = jour.trains.filter((t) => t.annonces.length > 0);
            const n = actifs.reduce((k, t) => k + t.annonces.length, 0);
            const quand = libelleJour(jour.jour, aujourdhui);
            return (
              <h1 className={s.titre}>
                {quand}
                {n === 0 ? (
                  ", rien encore"
                ) : (
                  <>
                    ,{" "}
                    <em>
                      {n} annonce{n > 1 ? "s" : ""}
                    </em>
                  </>
                )}
              </h1>
            );
          })()}
          {jour.trains.filter((t) => t.annonces.length > 0).length === 0 && (
            <p className={`${s.petit} ${s.vide}`}>
              Personne n&apos;a encore publié pour ce jour. Soyez le premier :
              proposez ou cherchez une place.
            </p>
          )}
          {(["aller", "retour"] as const).map((sens) => {
            const trains = jour.trains.filter(
              (t) => t.sens === sens && t.annonces.length > 0,
            );
            if (!trains.length) return null;
            return (
              <section
                key={sens}
                style={{ display: "flex", flexDirection: "column", gap: 10 }}
              >
                <h2 className={s.h2}>
                  {sens === "aller"
                    ? "Aller · Montbard → Paris"
                    : "Retour · Paris → Montbard"}
                </h2>
                {trains.flatMap((t) =>
                  t.annonces.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`${s.carte} ${s.ligne}`}
                      onClick={() => setOuverte(a.id)}
                    >
                      <span
                        className={`${s.avatar} ${a.estMoi ? s.av3 : teinte(a.auteur)}`}
                        aria-hidden="true"
                      >
                        {a.auteur.slice(0, 1).toUpperCase()}
                      </span>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                        }}
                      >
                        <span className={s.titreLigne}>{titreAnnonce(a)}</span>
                        <span className={s.petit}>{sousTitre(a)}</span>
                      </span>
                      <span className={s.train}>
                        <span className={s.heure}>
                          {t.sens === "aller" ? t.depart : t.arrivee}
                        </span>
                        <span className={s.petit} style={{ fontSize: 12 }}>
                          {t.sens === "aller"
                            ? `Paris ${t.arrivee}`
                            : `de Paris ${t.depart}`}
                        </span>
                        <span
                          className={`${s.etiquette} ${a.sorte === "demande" ? s.eDemande : (a.restantes ?? 0) > 0 ? s.eOffre : s.eComplet}`}
                        >
                          {a.sorte === "demande"
                            ? "Cherche"
                            : (a.restantes ?? 0) > 0
                              ? `${a.restantes} place${(a.restantes ?? 0) > 1 ? "s" : ""}`
                              : "Complet"}
                        </span>
                      </span>
                    </button>
                  )),
                )}
              </section>
            );
          })}
          {jour.trains.some((t) => t.annonces.length === 0) && (
            <p className={s.petit}>
              Personne encore sur :{" "}
              {jour.trains
                .filter((t) => t.annonces.length === 0)
                .map((t) =>
                  t.sens === "aller"
                    ? `aller ${t.depart}`
                    : `retour arr. ${t.arrivee}`,
                )
                .join(" · ")}
              .
            </p>
          )}
        </>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {jours.map((j) => (
            <button
              key={j.jour}
              type="button"
              className={`${s.carte} ${s.ligne}`}
              onClick={() => {
                setChoisi(j.jour);
                setVue("jour");
              }}
            >
              <span style={{ width: 64 }}>
                <span className={s.titreLigne} style={{ display: "block" }}>
                  {JOURS_COURTS[jourSemaine(j.jour) - 1]}
                </span>
                <span className={s.petit}>
                  {+j.jour.slice(8)}/{j.jour.slice(5, 7)}
                </span>
              </span>
              <span
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <span style={{ fontSize: 14, fontWeight: 500 }}>
                  {j.places === 0
                    ? "Aucune place"
                    : `${j.places} place${j.places > 1 ? "s" : ""} proposée${j.places > 1 ? "s" : ""}`}
                </span>
                <span className={s.petit}>
                  {j.cherchent === 0
                    ? "Personne ne cherche"
                    : `${j.cherchent} personne${j.cherchent > 1 ? "s cherchent" : " cherche"}`}
                </span>
              </span>
              {j.moi && (
                <span className={`${s.etiquette} ${s.eOffre}`}>Vous</span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className={s.grille2}>
        <button
          type="button"
          className={s.btn}
          onClick={() => onPublier("offre")}
          disabled={etat.compte.role === "passager"}
        >
          Je propose
        </button>
        <button
          type="button"
          className={s.btn2}
          onClick={() => onPublier("demande")}
        >
          Je cherche
        </button>
      </div>
    </div>
  );
}

function titreAnnonce(a: VueAnnonce): string {
  const qui = a.estMoi ? "Vous" : a.auteur;
  // Le nombre de places est sur l'étiquette, à côté de l'heure.
  if (a.sorte === "offre")
    return `${qui} ${a.estMoi ? "conduisez" : "conduit"}`;
  return `${qui} ${a.estMoi ? "cherchez" : "cherche"} une place`;
}

function sousTitre(a: VueAnnonce): string {
  const parts: string[] = [];
  if (a.sorte === "offre")
    parts.push(`Départ ${a.depart}${a.lieu ? ` · ${a.lieu}` : ""}`);
  else
    parts.push(a.auteurRegulier ? "Voyageur régulier" : "Voyageur occasionnel");
  if (a.monAccord?.statut === "envoyee") parts.push("demande envoyée");
  if (a.monAccord?.statut === "acceptee") parts.push("c'est convenu");
  const attente = a.recus.filter((r) => r.statut === "envoyee").length;
  if (attente)
    parts.push(`${attente} demande${attente > 1 ? "s" : ""} à traiter`);
  return parts.join(" · ");
}

function ChangementsHoraires({
  aujourdhui,
  compte,
}: {
  aujourdhui: string;
  compte: Compte;
}) {
  const cle = "getgents:semur-montbard:changementsVus";
  const [vus, setVus] = useState<string[]>([]);
  useEffect(() => {
    try {
      setVus(JSON.parse(localStorage.getItem(cle) ?? "[]"));
    } catch {
      /* stockage indisponible : la carte reste */
    }
  }, []);
  const changements = TRAINS.flatMap((t) =>
    t.periodes
      .map((p, i) => ({ t, p, avant: t.periodes[i - 1] }))
      .filter(
        ({ p }) =>
          p.du && p.du >= aujourdhui && p.du <= ajouterJours(aujourdhui, 21),
      )
      .filter(
        ({ t }) => compte.trainAller === t.id || compte.trainRetour === t.id,
      ),
  ).filter(({ t, p }) => !vus.includes(`${t.id}@${p.du}`));
  if (!changements.length) return null;
  return (
    <>
      {changements.map(({ t, p, avant }) => (
        <div key={`${t.id}@${p.du}`} className={s.info}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>
            Changement d&apos;horaire à partir du {dateLisible(p.du!)}
          </p>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>
            {avant
              ? `Votre train ${t.sens === "aller" ? `${avant.depart} Montbard → ${avant.arrivee} Paris` : `${avant.depart} Paris → ${avant.arrivee} Montbard`} devient `
              : "Nouveau train : "}
            <strong>{libelleComplet(t, p.du!)}</strong>. Les annonces sur ce
            train suivent le nouvel horaire.
          </p>
          <button
            type="button"
            className={s.btn2}
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              const n = [...vus, `${t.id}@${p.du}`];
              setVus(n);
              try {
                localStorage.setItem(cle, JSON.stringify(n));
              } catch {
                /* rien */
              }
            }}
          >
            J&apos;ai compris
          </button>
        </div>
      ))}
    </>
  );
}

function BandeauRoute({
  jour,
  carburant,
}: {
  jour: string;
  carburant: Carburant;
}) {
  const [infos, setInfos] = useState<Infos | null>(null);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    let vivant = true;
    appel<Infos>(`/api/semur-montbard/infos?jour=${jour}`)
      .then((i) => vivant && setInfos(i))
      .catch(() => vivant && setInfos(null));
    return () => {
      vivant = false;
    };
  }, [jour, carburant]);
  if (!infos || (!infos.route && !infos.carburant)) return null;
  const alerte = infos.route?.niveau === "alerte";
  return (
    <div className={`${s.bandeau} ${alerte ? "" : s.bandeauCalme}`}>
      <span className={s.icone} aria-hidden="true">
        {alerte ? (
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#c2410c"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M12 2v20M4 6l16 12M20 6L4 18" />
          </svg>
        ) : (
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#166534"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 17h14v-5l-2-5H7l-2 5z" />
            <circle cx="8" cy="17" r="2" />
            <circle cx="16" cy="17" r="2" />
          </svg>
        )}
      </span>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          gap: 2,
        }}
      >
        {infos.route && (
          <p style={{ margin: 0, fontWeight: 600, lineHeight: 1.4 }}>
            {infos.route.texte}
          </p>
        )}
        {infos.carburant && (
          <>
            <button
              type="button"
              className={s.repli}
              aria-expanded={ouvert}
              onClick={() => setOuvert(!ouvert)}
            >
              {infos.carburant.nom} le moins cher :{" "}
              {infos.carburant.meilleure.prix} · {infos.carburant.meilleure.nom}{" "}
              {ouvert ? "▴" : "▾"}
            </button>
            {ouvert && (
              <div>
                {infos.carburant.stations.map((st) => (
                  <div key={st.nom} className={s.station}>
                    <span>{st.nom}</span>
                    <span style={{ whiteSpace: "nowrap" }}>
                      {st.prix ?? "—"}
                    </span>
                  </div>
                ))}
                <p style={{ margin: "4px 0 0", fontSize: 12 }}>
                  Prix officiels (prix-carburants.gouv.fr)
                  {infos.carburant.maj
                    ? `, relevé le plus récent : ${new Date(infos.carburant.maj).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                    : ""}
                  .
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── Détail d'une annonce ──────────────────────────────────────────────────

function DetailAnnonce({
  annonce: a,
  compte,
  aujourdhui,
  onRetour,
  onChange,
}: {
  annonce: VueAnnonce;
  compte: Compte;
  aujourdhui: string;
  onRetour: () => void;
  onChange: (fermer: boolean) => Promise<void>;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const train = trainParId(a.trainId);

  async function agir(url: string, init: RequestInit, fermer = false) {
    setEnCours(true);
    setErreur(null);
    try {
      await appel(url, init);
      await onChange(fermer);
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnCours(false);
    }
  }
  const accord = (id: string, action: string) =>
    agir(`/api/semur-montbard/accords/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ action }),
    });

  const offre = a.sorte === "offre";
  const peutDemander =
    !a.estMoi &&
    (!a.monAccord || a.monAccord.statut === "refusee") &&
    (offre ? (a.restantes ?? 0) > 0 : compte.role !== "passager");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <button type="button" className={s.lien} onClick={onRetour}>
        ‹ Retour
      </button>
      <h1 className={s.h1}>
        {a.estMoi
          ? offre
            ? "Votre offre"
            : "Votre demande"
          : offre
            ? `${a.auteur} conduit`
            : `${a.auteur} cherche une place`}
      </h1>
      <div
        className={s.carte}
        style={{ display: "flex", flexDirection: "column", gap: 10 }}
      >
        <div className={s.detail}>
          <span className={s.petit}>Jour</span>
          <b>
            {libelleJour(a.jour, aujourdhui)}
            {a.jour === aujourdhui || a.jour === ajouterJours(aujourdhui, 1)
              ? `, ${dateLisible(a.jour)}`
              : ""}
          </b>
        </div>
        <div className={s.detail}>
          <span className={s.petit}>Train</span>
          <b>{train ? libelleComplet(train, a.jour) : "—"}</b>
        </div>
        {offre && (
          <>
            <div className={s.detail}>
              <span className={s.petit}>
                {train?.sens === "retour" ? "Rendez-vous à" : "Départ"}
              </span>
              <b>{a.depart}</b>
            </div>
            <div className={s.detail}>
              <span className={s.petit}>Rendez-vous</span>
              <b>
                {a.adresse ??
                  (a.lieu
                    ? `${a.lieu} (adresse après accord)`
                    : "adresse après accord")}
              </b>
            </div>
            <div className={s.detail}>
              <span className={s.petit}>Places libres</span>
              <b>
                {a.restantes} sur {a.places}
              </b>
            </div>
          </>
        )}
        {!a.estMoi && (
          <div className={s.detail}>
            <span className={s.petit}>{a.auteur} voyage</span>
            <b>{a.auteurRegulier ? "Régulièrement" : "Occasionnellement"}</b>
          </div>
        )}
      </div>

      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}

      {a.estMoi ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 className={s.h2}>
            {offre ? "Demandes de place" : "Propositions"}
          </h2>
          {a.recus.length === 0 && (
            <p className={`${s.petit} ${s.vide}`}>
              Personne pour l&apos;instant. Les voyageurs concernés ont été
              prévenus.
            </p>
          )}
          {a.recus.map((r) => (
            <div
              key={r.id}
              className={s.carte}
              style={{ display: "flex", flexDirection: "column", gap: 8 }}
            >
              <p className={s.titreLigne}>
                {r.prenom}{" "}
                {r.statut === "envoyee"
                  ? offre
                    ? "demande une place"
                    : "propose de vous emmener"
                  : r.statut === "acceptee"
                    ? "· c'est convenu"
                    : "· refusé"}
              </p>
              {r.statut === "envoyee" && (
                <div className={s.grille2}>
                  <button
                    type="button"
                    className={s.btn}
                    disabled={enCours}
                    onClick={() => accord(r.id, "accepter")}
                  >
                    Accepter
                  </button>
                  <button
                    type="button"
                    className={s.btn2}
                    disabled={enCours}
                    onClick={() => accord(r.id, "refuser")}
                  >
                    Refuser
                  </button>
                </div>
              )}
              {r.statut === "acceptee" && r.telephone && (
                <>
                  <Contact prenom={r.prenom} telephone={r.telephone} />
                  <button
                    type="button"
                    className={`${s.lien}`}
                    style={{ color: "#b91c1c" }}
                    disabled={enCours}
                    onClick={() => accord(r.id, "annuler")}
                  >
                    Annuler ce trajet avec {r.prenom}
                  </button>
                </>
              )}
            </div>
          ))}
          <button
            type="button"
            className={`${s.btn2} ${s.danger}`}
            disabled={enCours}
            onClick={() =>
              agir(
                `/api/semur-montbard/annonces/${a.id}`,
                { method: "DELETE" },
                true,
              )
            }
          >
            Retirer mon annonce
          </button>
        </div>
      ) : a.monAccord?.statut === "acceptee" && a.contact ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className={s.ok}>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>
              C&apos;est convenu avec {a.contact.prenom}.
            </p>
            <p className={s.numero}>{a.contact.telephone}</p>
            {a.adresse && (
              <>
                <p style={{ margin: "4px 0 0", fontSize: 14 }}>
                  Rendez-vous : {a.adresse}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.adresse)}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    fontWeight: 600,
                    fontSize: 14,
                    color: "#065f46",
                    minHeight: 32,
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  Ouvrir dans une carte
                </a>
              </>
            )}
          </div>
          <Contact
            prenom={a.contact.prenom}
            telephone={a.contact.telephone}
            sansNumero
          />
          <button
            type="button"
            className={s.lien}
            style={{ color: "#b91c1c" }}
            disabled={enCours}
            onClick={() => accord(a.monAccord!.id, "annuler")}
          >
            {offre ? "Annuler ma place" : "Annuler ce trajet"}
          </button>
        </div>
      ) : a.monAccord?.statut === "envoyee" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p className={`${s.p} ${s.carte}`}>
            Demande envoyée. En attente de la réponse de {a.auteur}.
          </p>
          <button
            type="button"
            className={s.btn2}
            disabled={enCours}
            onClick={() => accord(a.monAccord!.id, "annuler")}
          >
            Retirer ma demande
          </button>
        </div>
      ) : peutDemander ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {a.monAccord?.statut === "refusee" && (
            <p className={s.petit}>
              {a.auteur} n&apos;a pas pu accepter votre précédente demande.
            </p>
          )}
          <button
            type="button"
            className={s.btn}
            disabled={enCours}
            onClick={() =>
              agir(`/api/semur-montbard/annonces/${a.id}/accord`, {
                method: "POST",
              })
            }
          >
            {offre ? "Demander une place" : "Proposer de l'emmener"}
          </button>
          <p className={s.petit}>
            {a.auteur} est prévenu.{" "}
            {offre ? "Son numéro et l'adresse du rendez-vous" : "Son numéro"}{" "}
            s&apos;afficheront ici dès qu&apos;il accepte.
          </p>
        </div>
      ) : (
        <p className={s.petit}>
          {offre
            ? "Plus de place libre sur ce trajet."
            : "Votre profil indique que vous ne conduisez pas."}
        </p>
      )}
    </div>
  );
}

function Contact({
  prenom,
  telephone,
  sansNumero,
}: {
  prenom: string;
  telephone: string;
  sansNumero?: boolean;
}) {
  const intl = telephoneInternational(telephone);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {!sansNumero && (
        <p className={s.p}>
          {prenom} : <b>{telephone}</b>
        </p>
      )}
      <div className={s.grille2}>
        <a className={s.btn} href={`sms:${intl}`}>
          Envoyer un SMS
        </a>
        <a className={s.btn2} href={`tel:${intl}`}>
          Appeler
        </a>
      </div>
    </div>
  );
}

// ── Publier ───────────────────────────────────────────────────────────────

function heureMoins(h: string, minutes: number): string {
  const [hh, mm] = h.split(":").map(Number);
  const t = (hh * 60 + mm - minutes + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

function Publier({
  aujourdhui,
  compte,
  sorteInitiale,
  onPublie,
  onAnnule,
}: {
  aujourdhui: string;
  compte: Compte;
  sorteInitiale: Sorte | null;
  onPublie: () => Promise<void>;
  onAnnule: () => void;
}) {
  const [sorte, setSorte] = useState<Sorte>(
    compte.role === "passager" ? "demande" : (sorteInitiale ?? "offre"),
  );
  const [jour, setJour] = useState(ajouterJours(aujourdhui, 1));
  const jours = Array.from({ length: 15 }, (_, i) =>
    ajouterJours(aujourdhui, i),
  );
  const trains = TRAINS.filter((t) => periodeLe(t, jour));
  const [trainChoisi, setTrainId] = useState(compte.trainAller ?? "");
  // Un train qui ne circule pas le jour choisi retombe sur le premier du jour.
  const trainId = trains.some((t) => t.id === trainChoisi)
    ? trainChoisi
    : (trains[0]?.id ?? "");
  const train = trainParId(trainId);
  const periode = train ? periodeLe(train, jour) : null;
  const [places, setPlaces] = useState(3);
  const [depart, setDepart] = useState("");
  const [adresse, setAdresse] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  // Valeurs proposées selon le train : départ 35 min avant le TGV à l'aller,
  // à l'arrivée au retour ; rendez-vous à la gare de Montbard au retour.
  useEffect(() => {
    if (!train || !periode) return;
    setDepart(
      train.sens === "aller"
        ? heureMoins(heureMontbard(train, periode), 35)
        : periode.arrivee,
    );
    setAdresse((a) =>
      train.sens === "retour" && (!a || !a.includes("Semur"))
        ? "Gare de Montbard, 21500 Montbard"
        : a === "Gare de Montbard, 21500 Montbard"
          ? ""
          : a,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainId, jour]);

  async function publier(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await appel("/api/semur-montbard/annonces", {
        method: "POST",
        body: JSON.stringify({ sorte, jour, trainId, places, depart, adresse }),
      });
      await onPublie();
    } catch (x) {
      setErreur((x as Error).message);
      setEnCours(false);
    }
  }

  return (
    <form
      onSubmit={publier}
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      <button type="button" className={s.lien} onClick={onAnnule}>
        ‹ Retour
      </button>
      <div className={s.segments}>
        <button
          type="button"
          className={s.choix}
          aria-pressed={sorte === "offre"}
          onClick={() => setSorte("offre")}
          disabled={compte.role === "passager"}
        >
          Je propose
        </button>
        <button
          type="button"
          className={s.choix}
          aria-pressed={sorte === "demande"}
          onClick={() => setSorte("demande")}
        >
          Je cherche
        </button>
      </div>
      <div>
        <label className={s.lab} htmlFor="sm-jour">
          Jour
        </label>
        <select
          id="sm-jour"
          className={s.champ}
          value={jour}
          onChange={(e) => setJour(e.target.value)}
        >
          {jours.map((j) => (
            <option key={j} value={j}>
              {libelleJour(j, aujourdhui)}
              {j === aujourdhui || j === ajouterJours(aujourdhui, 1)
                ? ` · ${dateLisible(j)}`
                : ""}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={s.lab} htmlFor="sm-train">
          Train
        </label>
        <select
          id="sm-train"
          className={s.champ}
          value={trainId}
          onChange={(e) => setTrainId(e.target.value)}
        >
          {trains.map((t) => (
            <option key={t.id} value={t.id}>
              {t.sens === "aller" ? "Aller · " : "Retour · "}
              {libelleComplet(t, jour)}
            </option>
          ))}
        </select>
      </div>
      {sorte === "offre" ? (
        <>
          <div>
            <p className={s.lab}>Places libres</p>
            <div className={s.stepper}>
              <button
                type="button"
                className={s.btn2}
                aria-label="Une place de moins"
                onClick={() => setPlaces(Math.max(1, places - 1))}
              >
                −
              </button>
              <span aria-live="polite">{places}</span>
              <button
                type="button"
                className={s.btn2}
                aria-label="Une place de plus"
                onClick={() => setPlaces(Math.min(6, places + 1))}
              >
                +
              </button>
            </div>
          </div>
          <div>
            <label className={s.lab} htmlFor="sm-depart">
              {train?.sens === "retour" ? "Rendez-vous à" : "Départ à"}
            </label>
            <input
              id="sm-depart"
              className={s.champ}
              type="time"
              required
              value={depart}
              onChange={(e) => setDepart(e.target.value)}
            />
          </div>
          <div>
            <label className={s.lab} htmlFor="sm-adresse">
              Adresse du rendez-vous
            </label>
            <input
              id="sm-adresse"
              className={s.champ}
              required
              maxLength={200}
              placeholder="4 rue …, 21140 Semur-en-Auxois"
              value={adresse}
              onChange={(e) => setAdresse(e.target.value)}
            />
            <p className={s.petit} style={{ marginTop: 6 }}>
              Tout le monde voit la commune. L&apos;adresse exacte n&apos;est
              donnée qu&apos;aux passagers que vous acceptez. Terminez par le
              code postal et la commune.
            </p>
          </div>
        </>
      ) : (
        <p className={s.petit}>
          Les conducteurs de ce train ce jour-là sont prévenus de votre demande.
        </p>
      )}
      {erreur && (
        <p className={s.erreur} role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className={s.btn} disabled={enCours || !trainId}>
        {enCours ? "Publication…" : "Publier"}
      </button>
    </form>
  );
}
