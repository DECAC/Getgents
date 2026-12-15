"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Relais de `window.getgents.signaler` (voir `AMORCE_ARTEFACT`) : le
 * document est isolé (origine opaque), il écrit à la page parente, qui poste
 * le signalement à `url` (route du lien) avec ses propres cookies — mêmes
 * gardes que le document. Seul NOTRE cadre est écouté. `url` absente
 * (signalements coupés, fiche de l'auteur, vignette) : rien n'est relayé, le
 * document rejette l'appel au bout d'1,5 s avec un message lisible.
 * `onEnvoye` : la page Getgents affiche la mention FIXE de ce qui est parti.
 */
export function useSignalementsPage(
  cadre: RefObject<HTMLIFrameElement | null>,
  url: string | null | undefined,
  langue: "fr" | "en" = "fr",
  onEnvoye?: () => void
) {
  const rappel = useRef(onEnvoye);
  rappel.current = onEnvoye;
  useEffect(() => {
    if (!url) return;
    const repondre = (msg: Record<string, unknown>) => cadre.current?.contentWindow?.postMessage(msg, "*");
    const injoignable = langue === "en" ? "The report couldn't be sent: check your connection." : "Le signalement n'a pas pu être envoyé : vérifiez la connexion.";

    const surMessage = async (e: MessageEvent) => {
      if (!e.source || e.source !== cadre.current?.contentWindow) return;
      const d = e.data as { getgents?: string; id?: unknown; donnees?: unknown } | null;
      if (d?.getgents === "signalement?") return repondre({ getgents: "signalement!" });
      if (d?.getgents !== "signalement" || typeof d.id !== "string") return;
      const id = d.id;
      try {
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d.donnees ?? {}) });
        const corps = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
        if (r.ok) {
          repondre({ getgents: "signalement:reponse", id, ok: true, signalement: corps.id ?? null });
          rappel.current?.();
        } else repondre({ getgents: "signalement:reponse", id, ok: false, erreur: corps.error ?? injoignable });
      } catch {
        repondre({ getgents: "signalement:reponse", id, ok: false, erreur: injoignable });
      }
    };
    window.addEventListener("message", surMessage);
    // Le document a pu demander avant qu'on écoute : on se présente.
    repondre({ getgents: "signalement!" });
    return () => window.removeEventListener("message", surMessage);
  }, [cadre, url, langue]);
}
