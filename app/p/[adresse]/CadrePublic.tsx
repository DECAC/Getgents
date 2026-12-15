"use client";

import { useEffect, useRef, useState } from "react";
import { adresseDirecte, useCadreAvecRepli } from "@/components/shared/useCadreAvecRepli";
import { useSignalementsPage } from "@/components/shared/useSignalementsPage";
import { MENTION_ENVOI } from "@/lib/signalements";
import styles from "./public.module.css";

/**
 * Le document d'une page publique, isolé comme chez un destinataire (cadre
 * `sandbox`, repli si le domaine de contenu est bloqué). Seul relais : les
 * signalements, si l'auteur les a activés. Ni assistant, ni stockage partagé,
 * ni bouton de réponse : une page publique se LIT.
 */
export default function CadrePublic({ adresse, titre, signalements }: { adresse: string; titre: string; signalements: boolean }) {
  const cadre = useRef<HTMLIFrameElement>(null);
  const src = `/api/public/${encodeURIComponent(adresse)}/contenu`;
  const repli = useCadreAvecRepli(src, cadre);
  const [envoye, setEnvoye] = useState(0);
  useSignalementsPage(cadre, signalements ? `/api/public/${encodeURIComponent(adresse)}/signalement` : null, "fr", () => setEnvoye((n) => n + 1));
  useEffect(() => {
    if (!envoye) return;
    const t = window.setTimeout(() => setEnvoye(0), 7000);
    return () => window.clearTimeout(t);
  }, [envoye]);

  return (
    <>
      <iframe
        ref={cadre}
        className={styles.cadre}
        src={repli.direct ? adresseDirecte(src) : src}
        onLoad={repli.onLoad}
        title={titre}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
        referrerPolicy="no-referrer"
      />
      {envoye > 0 && (
        <div className={styles.envoye} role="status">
          {MENTION_ENVOI.fr}
        </div>
      )}
    </>
  );
}
