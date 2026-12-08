"use client";

import { useEffect, type RefObject } from "react";
import { contenuLigneSse, sansMarqueur } from "@/lib/activitePage";

/**
 * Relais du `window.claude.complete` d'une page qui dessine son PROPRE chat
 * (voir `AMORCE_ARTEFACT`). Le document est isolé (origine opaque) : il
 * écrit à la page parente, qui pose la question à l'assistant de la page
 * (`url` : route du lien chez le lecteur, route de la page chez l'auteur),
 * lit le flux JUSQU'AU BOUT et rend le texte entier — `complete` promet une
 * chaîne, pas un flux. Le marqueur « hors page » est retiré : il est pour
 * l'auteur, pas pour le lecteur.
 *
 * Seul NOTRE cadre est écouté. `url` absente (assistant coupé, vignette) :
 * rien n'est relayé, le document rejette l'appel au bout d'1,5 s.
 */
export function useAssistantIntegre(cadre: RefObject<HTMLIFrameElement | null>, url: string | null | undefined, langue: "fr" | "en" = "fr") {
  useEffect(() => {
    if (!url) return;
    const repondre = (msg: Record<string, unknown>) => cadre.current?.contentWindow?.postMessage(msg, "*");

    const surMessage = async (e: MessageEvent) => {
      if (!e.source || e.source !== cadre.current?.contentWindow) return;
      const d = e.data as { getgents?: string; id?: unknown; messages?: unknown } | null;
      if (d?.getgents === "assistant?") return repondre({ getgents: "assistant!" });
      if (d?.getgents !== "assistant" || typeof d.id !== "string") return;
      const id = d.id;
      try {
        const texte = await demander(url, d.messages, MESSAGES[langue]);
        repondre({ getgents: "assistant:reponse", id, ok: true, texte });
      } catch (err) {
        repondre({ getgents: "assistant:reponse", id, ok: false, erreur: (err as Error).message });
      }
    };
    window.addEventListener("message", surMessage);
    // Le document a pu demander avant qu'on écoute : on se présente.
    repondre({ getgents: "assistant!" });
    return () => window.removeEventListener("message", surMessage);
  }, [cadre, url, langue]);
}

// Les refus de la route arrivent déjà traduits (`avecMessagesTraduits`) ; ceux-ci sont les nôtres.
const MESSAGES = {
  fr: { injoignable: "L'assistant est injoignable : vérifiez la connexion.", echec: "L'assistant n'a pas pu répondre. Réessayez dans un instant." },
  en: { injoignable: "The assistant can't be reached: check your connection.", echec: "The assistant could not answer. Try again in a moment." },
};

/** Pose la question et lit la réponse ENTIÈRE (flux SSE de l'assistant). */
async function demander(url: string, messages: unknown, m: { injoignable: string; echec: string }): Promise<string> {
  let r: Response;
  try {
    r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages, integre: true }) });
  } catch {
    throw new Error(m.injoignable);
  }
  if (!r.ok || !r.body) {
    const corps = (await r.json().catch(() => ({}))) as { error?: string };
    throw new Error(corps.error || m.echec);
  }
  const lecteur = r.body.getReader();
  const decodeur = new TextDecoder();
  let reste = "";
  let texte = "";
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    reste += decodeur.decode(value, { stream: true });
    const lignes = reste.split("\n");
    reste = lignes.pop() ?? "";
    for (const l of lignes) texte += contenuLigneSse(l);
  }
  texte += contenuLigneSse(reste + decodeur.decode());
  const propre = sansMarqueur(texte).texte.trim();
  if (!propre) throw new Error(m.echec);
  return propre;
}
