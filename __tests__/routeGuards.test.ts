import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Aucune route ne doit repartir sans garde.
 *
 * Ce test ne vérifie pas une logique, il vérifie une DISCIPLINE : le défaut
 * d'origine n'était pas une garde mal écrite, c'était treize routes qui n'en
 * avaient aucune — dont `/api/chat`, par où passait l'exfiltration de
 * l'environnement serveur. Le risque n'est pas qu'une garde soit cassée, c'est
 * qu'une route future soit ajoutée sans y penser.
 *
 * Toute nouvelle route doit donc soit appeler une garde connue, soit être
 * inscrite ci-dessous avec la raison de son ouverture.
 */

const GARDES = [
  "requireUser",
  "requireUserWithQuota",
  "requireGentAccess",
  "requireGentOrDraftAccess",
  "requireDraftOwner",
  "checkCronSecret",
  // Publiciste (lib/server/routePubliciste.ts) : requireUser + refusOffrePages.
  "auteurPubliciste",
  // Semur-Montbard (lib/server/covoit/service.ts) : session signée du voyageur,
  // qui n'a pas de compte Getgents.
  "compteConnecte",
  "idConnecte",
];

/** Routes publiques PAR NATURE, chacune avec sa justification. */
const OUVERTES: Record<string, string> = {
  "app/api/auth/bootstrap/route.ts": "appelle requireUser (détecté par le motif générique)",
  "app/api/links/[token]/route.ts": "révocation — garde par requireUser + requireGentAccess",
  "app/api/links/[token]/chat/route.ts": "authentifiée par le jeton du lien",
  "app/api/links/[token]/refresh/route.ts": "authentifiée par le jeton du lien",
  "app/api/links/[token]/starters/route.ts": "authentifiée par le jeton du lien",
  // Signalement d'incident : celui qui signale n'a PAS de compte — c'est
  // précisément pourquoi il n'avait aucun moyen de se faire entendre. Le jeton
  // du lien autorise le dépôt, et le débit est plafonné à trois par heure et
  // par lien, une route ouverte qui envoie des e-mails étant sinon un
  // distributeur de courrier indésirable.
  "app/api/links/[token]/signalement/route.ts": "jeton du lien + plafond de débit",
  "app/api/gmail/callback/route.ts": "atterrissage OAuth Google — état signé + requireUser",
  "app/api/whatsapp/webhook/route.ts": "webhook Meta — vérifié par WHATSAPP_VERIFY_TOKEN",
  "app/api/demande-acces/route.ts": "demande d'accès d'un visiteur sans compte — champ piège et plafonds lus dans la table",
  // Semur-Montbard : on se connecte SANS compte Getgents ni mot de passe, par
  // un code e-mail. Code : champ piège, 60 s entre deux envois, 8 par adresse
  // et par jour, plafond horaire de l'instance. Connexion : 5 essais par code,
  // usage unique. Trajets et bandeau se REGARDENT sans compte (07/12) : prénom,
  // train, heure, commune — jamais un numéro ni une adresse (vueAnnonce).
  "app/api/semur-montbard/code/route.ts": "envoi d'un code de connexion — champ piège, plafonds par adresse et par heure",
  "app/api/semur-montbard/connexion/route.ts": "vérification du code (5 essais, usage unique) puis session signée",
  "app/api/semur-montbard/etat/route.ts": "trajets vus par un visiteur : prénom, train, heure, commune — numéros et adresses filtrés par vueAnnonce",
  "app/api/semur-montbard/infos/route.ts": "météo et prix publics, lus en cache de 30 min",
  "app/api/inscription/route.ts": "inscription d'un visiteur sans compte — plafond INSCRIPTIONS_PLAFOND, plafond horaire, champ piège ; compte créé par la clé de service",
  // Salon collaboratif : mêmes règles que /l/<jeton>. Le jeton du lien fait
  // l'authentification (resolveCollabLink + canChat), puis l'identité du
  // participant est vérifiée dans la session — 401 sans elle, 403 si elle est
  // inconnue. Un compte n'y est jamais demandé : c'est le principe même du
  // salon, où les invités entrent avec leur seul prénom.
  "app/api/collab/[token]/join/route.ts": "authentifiée par le jeton du salon",
  "app/api/collab/[token]/messages/route.ts": "jeton du salon + identité du participant",
  "app/api/collab/[token]/state/route.ts": "jeton du salon + identité du participant",
  // Mesure des propositions d'artefact : ce sont les VISITEURS, sans compte,
  // dont on veut connaître les verdicts. N'écrit qu'une ligne de journal aux
  // valeurs énumérées, sans base ni modèle, plafonnée par adresse.
  "app/api/telemetrie/artefact/route.ts": "journal seulement, valeurs énumérées, plafond par adresse",
  // Connecteur MCP (phase 1) : authentifié par un jeton porteur OAuth, émis
  // après consentement d'un commercial connecté (/oauth/autoriser, qui passe
  // par requireUser). 401 + WWW-Authenticate sans jeton valide.
  "app/api/mcp/route.ts": "jeton porteur OAuth (verifierAcces), 401 sans lui",
  // Inscription dynamique (RFC 7591) : Claude s'inscrit sans compte, par
  // nature. Ne donne aucun droit — le consentement d'un compte reste requis.
  "app/api/oauth/register/route.ts": "inscription de client OAuth, sans droit attaché",
  // Échange de code : client public, la preuve est le code_verifier PKCE et
  // le code à usage unique émis au consentement.
  "app/api/oauth/token/route.ts": "code à usage unique + PKCE, ou jeton de renouvellement",
  // Le document d'un artefact partagé : c'est le DESTINATAIRE, sans compte,
  // qui le lit. Le jeton (24 octets aléatoires) autorise la lecture seule ;
  // le contenu est servi sous CSP sandbox, sans accès à rien d'autre.
  "app/api/partage/[jeton]/contenu/route.ts": "authentifiée par le jeton du partage, lecture seule, sandbox",
  // Domaine de contenu : aucune session là-bas, l'adresse SIGNÉE par getgents.ai
  // (après vérification de l'accès) fait foi — lecture seule, sandbox.
  "app/api/contenu/[token]/route.ts": "adresse signée (HMAC, 10 min) émise après contrôle d'accès, lecture seule, sandbox",
  // Assistant du document : le destinataire n'a pas de compte. Jeton du
  // partage + option activée par le propriétaire, qui paie (quota) ; plafond
  // de questions par lien.
  "app/api/partage/[jeton]/assistant/route.ts": "jeton du partage + option du propriétaire + plafond par lien",
  // Accès protégé par code : le destinataire n'a pas de compte. Le jeton du
  // lien fait l'accès ; le code part à l'adresse ENREGISTRÉE (jamais fournie
  // par l'appelant), renvoi limité à 60 s, envois et essais plafonnés.
  "app/api/rappel/route.ts": "jeton signé (HMAC) d'un e-mail de rappel : compte et action dans le jeton, 14 jours, POST seulement",
  "app/api/partage/[jeton]/code/route.ts": "jeton du partage, code envoyé à l'adresse enregistrée, débit plafonné",
  "app/api/partage/[jeton]/code/verifier/route.ts": "jeton du partage + code à usage unique, 5 essais",
  // Mesure de lecture : le destinataire n'a pas de compte. Jeton du lien +
  // garde du code d'accès ; anonyme sans son accord (le jour seulement),
  // n'écrit qu'une ligne par visite, ne lit rien et répond toujours 204.
  "app/api/partage/[jeton]/lecture/route.ts": "jeton du partage + accès par code, une ligne par visite, rien en lecture",
  "app/api/partage/[jeton]/reponse/route.ts": "jeton du partage + accès par code + option de l'auteur, une réponse par lien",
  "app/api/partage/[jeton]/stockage/route.ts": "jeton du partage + accès par code, bornes et débit par lien, données de la page seule",
  "app/api/public/[adresse]/contenu/route.ts": "page PUBLIÉE seulement (plateforme ouverte, publication active, page non protégée, relu à chaque requête), document sous CSP sandbox",
  "app/api/public/[adresse]/image/route.ts": "page PUBLIÉE seulement (mêmes gardes que /p/), image de la version courante, rien d'autre",
  "app/api/public/[adresse]/signalement/route.ts": "page PUBLIÉE + option de l'auteur, mêmes gardes de débit et de doublon que le lien privé (recevoirSignalement)",
  "app/api/partage/[jeton]/signalement/route.ts": "jeton du partage + accès par code + option de l'auteur, débit par lecteur et par page lus dans la table, aucun texte rendu en lecture",
};

function routes(dir: string, acc: string[] = []): string[] {
  for (const entree of readdirSync(dir)) {
    const chemin = join(dir, entree);
    if (statSync(chemin).isDirectory()) routes(chemin, acc);
    else if (entree === "route.ts") acc.push(chemin);
  }
  return acc;
}

describe("gardes des routes API", () => {
  const fichiers = routes("app/api");

  it("trouve bien toutes les routes du projet", () => {
    expect(fichiers.length).toBeGreaterThan(15);
  });

  it("n'en laisse aucune sans garde ni justification", () => {
    const sansGarde = fichiers.filter((f) => {
      if (OUVERTES[f]) return false;
      const src = readFileSync(f, "utf8");
      return !GARDES.some((g) => src.includes(g));
    });
    expect(sansGarde).toEqual([]);
  });

  it("ne garde aucune trace de l'ancien secret d'instance", () => {
    // `checkAppAccess` acceptait un secret unique et partagé, distribué à tout
    // visiteur par le middleware, et ne disait rien du PROPRIÉTAIRE du gent.
    for (const f of fichiers) {
      expect(readFileSync(f, "utf8")).not.toContain("checkAppAccess");
    }
  });

  it("n'a pas de justification d'ouverture devenue caduque", () => {
    // Une entrée qui ne correspond plus à aucun fichier signale une route
    // renommée ou supprimée : la liste doit rester une décision vivante.
    for (const f of Object.keys(OUVERTES)) {
      expect(fichiers).toContain(f);
    }
  });
});
