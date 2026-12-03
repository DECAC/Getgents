import { NextResponse } from "next/server";
import { isBrevoConfigured, sendBrevoEmail } from "@/lib/server/brevo";
import { DELAI_RENVOI_MS, DUREE_CODE_MS, empreinteCode, ENVOIS_MAX_JOUR, normaliserEmail, nouveauCode } from "@/lib/covoit/session";
import { aujourdhuiParis } from "@/lib/covoit/horaires";
import { ecrireCode, lireCode } from "@/lib/server/covoit/stockage";
import { enveloppe, erreur } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** Codes envoyés par cette instance sur l'heure : une route ouverte ne doit pas devenir un canon à e-mails. */
const PLAFOND_HEURE = 60;
const envois: number[] = [];

/** POST { email } : envoie un code à 6 chiffres. Même réponse que l'adresse soit connue ou non. */
export async function POST(req: Request) {
  return enveloppe(async () => {
    const corps = (await req.json().catch(() => null)) as { email?: unknown; site?: unknown } | null;
    // Champ piège : un robot le remplit, une personne ne le voit pas.
    if (corps?.site) return NextResponse.json({ ok: true });
    const email = normaliserEmail(corps?.email);
    if (!email) return erreur(400, "Adresse e-mail invalide.");
    const maintenant = Date.now();
    while (envois.length && maintenant - envois[0] > 3600_000) envois.shift();
    if (envois.length >= PLAFOND_HEURE) return erreur(429, "Trop de demandes en ce moment. Réessayez dans quelques minutes.");

    const jour = aujourdhuiParis();
    const avant = await lireCode(email);
    if (avant?.dernierEnvoi && maintenant - avant.dernierEnvoi < DELAI_RENVOI_MS)
      return erreur(429, `Un code vient de partir. Attendez ${Math.ceil((DELAI_RENVOI_MS - (maintenant - avant.dernierEnvoi)) / 1000)} s.`);
    const envoisJour = avant?.jourEnvois === jour ? avant.envoisJour : 0;
    if (envoisJour >= ENVOIS_MAX_JOUR) return erreur(429, "Trop de codes demandés aujourd'hui pour cette adresse. Réessayez demain.");

    const code = nouveauCode();
    await ecrireCode(email, {
      codeHash: empreinteCode(email, code),
      codeExpire: maintenant + DUREE_CODE_MS,
      essais: 0,
      dernierEnvoi: maintenant,
      envoisJour: envoisJour + 1,
      jourEnvois: jour,
    });
    envois.push(maintenant);

    if (process.env.NODE_ENV !== "production" && !isBrevoConfigured()) {
      console.log(`[getgents:semur-montbard] code de développement : ${code}`);
      return NextResponse.json({ ok: true });
    }
    const r = await sendBrevoEmail(
      email,
      `Votre code Semur-Montbard : ${code}`,
      `<div lang="fr" style="font-family:system-ui,sans-serif;font-size:15px;color:#111827;line-height:1.5">` +
        `<p>Votre code de connexion à Semur-Montbard :</p>` +
        `<p style="font-size:30px;font-weight:700;letter-spacing:6px;margin:18px 0">${code}</p>` +
        `<p>Il est valable 10 minutes. Si vous n'avez rien demandé, ignorez cet e-mail.</p></div>`
    );
    console.log(JSON.stringify({ tag: "getgents:semur-montbard", event: r.ok ? "code_envoye" : "code_non_envoye", note: r.ok ? undefined : r.note }));
    if (!r.ok) return erreur(502, "Le code n'a pas pu être envoyé. Réessayez dans un instant.");
    return NextResponse.json({ ok: true });
  });
}
