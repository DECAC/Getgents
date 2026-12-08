import { cookies } from "next/headers";
import { avecMessagesTraduits } from "@/lib/server/routeLecteur";
import { decisionAcces } from "@/lib/server/accesPartage";
import { nomCookie } from "@/lib/accesCode";
import { NextResponse } from "next/server";
import { compterQuestion, lireArtefact } from "@/lib/server/artefactsPartages";
import { historiqueValide, QUESTIONS_MAX_PAR_LIEN } from "@/lib/assistantDocument";
import { dateFigee, repondreAssistantPage } from "@/lib/server/assistantPage";
import { contexteForUser } from "@/lib/server/openRouterKey";
import { consommerPourVisiteur } from "@/lib/server/gentGuard";
import { getUser } from "@/lib/server/session";
import { debutDuMois } from "@/lib/offre";
import { plafondsDuCompte } from "@/lib/server/offre";
import { idsDesPages } from "@/lib/server/pages";
import { questionsDepuis } from "@/lib/server/activitePages";

/**
 * Assistant du document d'un artefact partagé. Le destinataire n'a pas de
 * compte : le JETON du lien fait l'accès, comme pour le document lui-même,
 * et l'option doit avoir été activée par le propriétaire.
 *
 * C'est le PROPRIÉTAIRE qui paie (sa clé personnelle, sinon son quota sur la
 * clé commune), et chaque lien est plafonné à QUESTIONS_MAX_PAR_LIEN : un
 * lien qui circule ne vide pas sa clé. Aucun outil, aucune recherche : le
 * modèle ne lit que le document.
 *
 * Deux entrées, un seul chemin : le panneau « Poser une question », et le
 * chat que la page dessine elle-même (`window.claude.complete`, relayé par
 * `useAssistantIntegre` — `integre: true`).
 */
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Le destinataire n'a jamais vu de « gent » : le message générique des liens ne lui parlerait pas.
const INDISPONIBLE = "L'assistant est momentanément indisponible. Le document reste consultable ; réessayez plus tard.";

async function traiter(req: Request, props: { params: Promise<{ jeton: string }> }) {
  const params = await props.params;
  const a = await lireArtefact(params.jeton);
  if (!a) return NextResponse.json({ error: "Ce lien n'existe pas ou a expiré." }, { status: 404 });
  // Page protégée par code : sans cookie d'accès valide, rien ne sort.
  if ((await decisionAcces(a, (await cookies()).get(nomCookie(a.jeton))?.value)) !== "ouvert")
    return NextResponse.json({ error: "Accès protégé : validez votre code." }, { status: 403 });
  if (!a.assistant || !a.ownerId) return NextResponse.json({ error: "L'assistant n'est pas activé sur ce document." }, { status: 403 });

  const corps = (await req.json().catch(() => ({}))) as { messages?: unknown; integre?: unknown };
  const historique = historiqueValide(corps.messages);
  if (!historique) return NextResponse.json({ error: "Question vide." }, { status: 400 });

  // Offre « pages » : questions plafonnées par mois, pour toutes les pages de l'auteur.
  const plafond = plafondsDuCompte(a.ownerId)?.questionsParMois;
  if (plafond != null) {
    const posees = await questionsDepuis(await idsDesPages(a.ownerId), debutDuMois()).catch(() => 0);
    if (posees >= plafond) {
      console.info(JSON.stringify({ tag: "getgents:offre", event: "plafond", genre: "questionsParMois" }));
      // Au visiteur, pas le détail du compte de l'auteur : l'assistant fait une pause.
      return NextResponse.json({ error: "L'assistant de cette page fait une pause jusqu'au début du mois prochain. Le document reste consultable." }, { status: 429 });
    }
  }

  const ctx = await contexteForUser(a.ownerId);
  if (!ctx.cle) return NextResponse.json({ error: INDISPONIBLE }, { status: 503 });
  const quota = await consommerPourVisiteur(ctx, "llm");
  if (!quota.ok) return NextResponse.json({ error: INDISPONIBLE }, { status: 429 });
  if (!(await compterQuestion(a.jeton, QUESTIONS_MAX_PAR_LIEN)))
    return NextResponse.json(
      { error: "L'assistant a répondu au nombre maximal de questions pour ce document. Posez vos questions à la personne qui vous l'a partagé." },
      { status: 429 }
    );

  // La question est gardée pour l'auteur, SANS nom ni lien (page et jour
  // seulement). Les essais de l'auteur sur sa propre page ne comptent pas.
  const moi = await getUser();
  return repondreAssistantPage({
    pageId: a.pageId,
    titre: a.titre,
    format: a.format,
    contenu: a.contenu,
    dateFigee: dateFigee(a.createdAt),
    historique,
    integre: corps.integre === true,
    enregistrer: !moi || moi.id !== a.ownerId,
    ctx,
    journal: { ownerId: a.ownerId, questions: a.questions + 1 },
  });
}

/** Messages d'erreur dans la langue du lecteur (lot anglais 1). */
export const POST = avecMessagesTraduits(traiter);
