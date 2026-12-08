import { NextResponse } from "next/server";
import { consigneAssistant, messageEchecAssistant, MODELE_ASSISTANT_PAGES, REPONSE_MAX_TOKENS, type MessageAssistant } from "@/lib/assistantDocument";
import type { FormatArtefact } from "@/lib/mcpPartage";
import { chatResponseFor } from "@/lib/server/chatEngine";
import type { ContexteLlm } from "@/lib/server/openRouterKey";
import { contenuLigneSse, sansMarqueur } from "@/lib/activitePage";
import { enregistrerQuestion, marquerQuestion } from "@/lib/server/activitePages";
import { complementsDeLaPage } from "@/lib/server/complementsPages";
import { instructionsDeLaPage } from "@/lib/server/instructionsPages";

/**
 * Laisse passer le flux tel quel, en lisant au passage le DÉBUT de la
 * réponse : le marqueur « hors page » dit que l'information manquait. La
 * question est marquée avant la fin du flux (flush), pour que la fonction ne
 * soit pas arrêtée entre les deux.
 */
function avecSuivi(corps: ReadableStream<Uint8Array>, questionId: string): ReadableStream<Uint8Array> {
  const lecteur = new TextDecoder();
  let reste = "";
  let debut = "";
  return corps.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(morceau, sortie) {
        sortie.enqueue(morceau);
        if (debut.length > 60) return;
        reste += lecteur.decode(morceau, { stream: true });
        const lignes = reste.split("\n");
        reste = lignes.pop() ?? "";
        for (const l of lignes) debut += contenuLigneSse(l);
      },
      async flush() {
        if (reste) debut += contenuLigneSse(reste);
        if (!debut.trim()) return;
        await marquerQuestion(questionId, sansMarqueur(debut).horsPage).catch((e) =>
          console.error(JSON.stringify({ tag: "getgents:activite", event: "question_non_marquee", detail: (e as Error).message }))
        );
      },
    })
  );
}

/**
 * L'appel au modèle de l'assistant d'une page, commun au LECTEUR (lien,
 * panneau ou chat intégré) et à l'AUTEUR (aperçu de la fiche). Les gardes
 * (accès, activation, plafonds, quota) restent dans chaque route : elles ne
 * sont pas les mêmes des deux côtés.
 *
 * `enregistrer` : la question est gardée pour l'onglet Assistant (page et
 * jour, sans nom ni lien). Faux pour les essais de l'auteur.
 */
export async function repondreAssistantPage(a: {
  pageId: string | null;
  titre: string;
  format: FormatArtefact;
  contenu: string;
  dateFigee: string;
  historique: MessageAssistant[];
  integre: boolean;
  enregistrer: boolean;
  ctx: ContexteLlm;
  journal: Record<string, unknown>;
}): Promise<Response> {
  const modele = MODELE_ASSISTANT_PAGES;
  // Précisions et instructions de l'auteur : lues avec la page, invisibles comme telles pour le visiteur.
  // Illisibles : l'assistant répond quand même, avec la page.
  const [complements, instructions] = await Promise.all([
    complementsDeLaPage(a.pageId).catch((e) => {
      console.error(JSON.stringify({ tag: "getgents:activite", event: "complements_illisibles", detail: (e as Error).message }));
      return [];
    }),
    instructionsDeLaPage(a.pageId).catch((e) => {
      console.error(JSON.stringify({ tag: "getgents:activite", event: "instructions_illisibles", detail: (e as Error).message }));
      return null;
    }),
  ]);
  const consigne = consigneAssistant({
    complements,
    instructions: instructions?.texte,
    titre: a.titre,
    format: a.format,
    contenu: a.contenu,
    dateFigee: a.dateFigee,
    integre: a.integre,
  });
  console.log(
    JSON.stringify({
      tag: "getgents:partage",
      event: "assistant_question",
      ...a.journal,
      integre: a.integre,
      consigneCaracteres: consigne.length,
      complements: complements.length,
      instructions: instructions?.texte.length ?? 0,
      historique: a.historique.length,
      modele,
    })
  );

  let questionId: string | null = null;
  if (a.enregistrer && a.pageId) {
    questionId = await enregistrerQuestion(a.pageId, a.historique[a.historique.length - 1].content).catch((e) => {
      console.error(JSON.stringify({ tag: "getgents:activite", event: "question_non_enregistree", detail: (e as Error).message }));
      return null;
    });
  }

  const amont = await chatResponseFor(
    { model: modele, messages: [{ role: "system", content: consigne }, ...a.historique], stream: true, max_tokens: REPONSE_MAX_TOKENS },
    a.ctx,
    "partage-assistant"
  );
  if (!amont.ok || !amont.body) {
    const detail = await amont.text().catch(() => "");
    // Clé refusée (limite de crédit atteinte, crédit épuisé) : journal dédié, à chercher en premier.
    const cleRefusee = amont.status === 401 || amont.status === 402 || amont.status === 403;
    console.error(
      JSON.stringify({
        tag: "getgents:partage",
        event: cleRefusee ? "assistant_cle_refusee" : "assistant_echec",
        status: amont.status,
        source: a.ctx.source,
        detail: detail.slice(0, 300),
      })
    );
    return NextResponse.json({ error: messageEchecAssistant(amont.status) }, { status: cleRefusee ? 503 : 502 });
  }
  return new Response(questionId ? avecSuivi(amont.body, questionId) : amont.body, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}

/** Date lisible de la version partagée, telle que la consigne la donne. */
export function dateFigee(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
}
