import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/session";
import { lirePage } from "@/lib/server/pages";
import { historiqueValide } from "@/lib/assistantDocument";
import { dateFigee, repondreAssistantPage } from "@/lib/server/assistantPage";
import { contexteForUser } from "@/lib/server/openRouterKey";
import { consommerPourVisiteur } from "@/lib/server/gentGuard";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * L'assistant d'une page, côté PROPRIÉTAIRE (08/12) : l'aperçu de la fiche et
 * le plein écran affichent la page comme un lecteur la voit, chat intégré
 * compris (`window.claude.complete`). Sans cette route, le chat de la page
 * restait muet chez son auteur — qui ne pouvait le tester qu'en navigation
 * privée.
 *
 * Mêmes règles que chez le lecteur (consigne, modèle, précisions), sauf :
 * l'auteur paie ses propres essais (son quota, pas le plafond mensuel de
 * questions de ses lecteurs), et ses questions ne sont PAS gardées dans
 * l'onglet Assistant. Assistant coupé : refusé, avec un message qui dit où
 * l'activer — l'aperçu montre ce que verra le lecteur.
 */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const page = await lirePage(auth.user.id, (await props.params).id).catch(() => null);
  if (!page) return NextResponse.json({ error: "Page introuvable." }, { status: 404 });
  if (!page.assistant)
    return NextResponse.json(
      { error: "L'assistant de cette page est coupé : activez-le dans l'onglet Assistant de la fiche pour que ce chat réponde." },
      { status: 403 }
    );

  const corps = (await req.json().catch(() => ({}))) as { messages?: unknown; integre?: unknown };
  const historique = historiqueValide(corps.messages);
  if (!historique) return NextResponse.json({ error: "Question vide." }, { status: 400 });

  const ctx = await contexteForUser(auth.user.id);
  if (!ctx.cle) return NextResponse.json({ error: "L'assistant est momentanément indisponible." }, { status: 503 });
  const quota = await consommerPourVisiteur(ctx, "llm");
  if (!quota.ok) return NextResponse.json({ error: "Vous avez atteint votre limite d'utilisation pour le moment. Réessayez plus tard." }, { status: 429 });

  return repondreAssistantPage({
    pageId: page.id,
    titre: page.titre,
    format: page.format,
    contenu: page.contenu,
    dateFigee: dateFigee(page.updatedAt),
    historique,
    integre: corps.integre === true,
    enregistrer: false,
    ctx,
    journal: { ownerId: auth.user.id, auteur: true },
  });
}
