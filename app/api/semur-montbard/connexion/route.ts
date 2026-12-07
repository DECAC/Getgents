import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { codeSaisi } from "@/lib/accesCode";
import { empreinteCode, ESSAIS_MAX, normaliserEmail } from "@/lib/covoit/session";
import { compteDeEmail, ecrireCode, lireCode } from "@/lib/server/covoit/stockage";
import { effacerSession, enveloppe, erreur, poserSession } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * POST { email, code } : vérifie le code, crée le compte au premier passage et
 * pose la session (180 jours). C'est la SEULE façon de se connecter : pas de
 * mot de passe (retiré le 07/12) — un code par nouvel appareil.
 */
export async function POST(req: Request) {
  return enveloppe(async () => {
    const corps = (await req.json().catch(() => null)) as { email?: unknown; code?: unknown } | null;
    const email = normaliserEmail(corps?.email);
    const code = codeSaisi(corps?.code);
    if (!email || !code) return erreur(400, "Saisissez le code à 6 chiffres reçu par e-mail.");
    const e = await lireCode(email);
    if (!e?.codeHash || !e.codeExpire) return erreur(400, "Demandez d'abord un code.");
    if (e.codeExpire < Date.now()) return erreur(400, "Ce code a expiré : demandez-en un nouveau.");
    if (e.essais >= ESSAIS_MAX) return erreur(429, "Trop d'essais : demandez un nouveau code.");
    const a = Buffer.from(empreinteCode(email, code));
    const b = Buffer.from(e.codeHash);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      await ecrireCode(email, { ...e, essais: e.essais + 1 });
      const reste = ESSAIS_MAX - e.essais - 1;
      return erreur(400, reste > 0 ? `Code incorrect. ${reste} essai${reste > 1 ? "s" : ""} restant${reste > 1 ? "s" : ""}.` : "Code incorrect. Demandez un nouveau code.");
    }
    // Usage unique : le code est effacé dès qu'il a servi.
    await ecrireCode(email, { ...e, codeHash: null, codeExpire: null, essais: 0 });
    const compte = await compteDeEmail(email);
    return poserSession(NextResponse.json({ ok: true, complet: compte.complet }), compte.id, compte.sessionVersion);
  });
}

/** DELETE : déconnexion. */
export async function DELETE() {
  return effacerSession(NextResponse.json({ ok: true }));
}
