import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { codeSaisi } from "@/lib/accesCode";
import { empreinteCode, ESSAIS_MAX, normaliserEmail } from "@/lib/covoit/session";
import { compteDeEmail, ecrireCode, lireCode } from "@/lib/server/covoit/stockage";
import { effacerSession, enveloppe, erreur, poserSession, poserVerif } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/**
 * POST { email, code } : vérifie le code, crée le compte au premier passage,
 * pose la session ET la preuve d'adresse (15 min) qui permet de choisir un
 * mot de passe sans l'ancien. Sert à l'inscription et à l'oubli du mot de
 * passe ; la connexion ordinaire passe par /connexion/mot-de-passe.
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
    const r = NextResponse.json({ ok: true, complet: compte.complet, aMotDePasse: compte.aMotDePasse });
    return poserVerif(poserSession(r, compte.id, compte.sessionVersion), compte.id);
  });
}

/** DELETE : déconnexion. */
export async function DELETE() {
  return effacerSession(NextResponse.json({ ok: true }));
}
