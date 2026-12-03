import { NextResponse } from "next/server";
import { normaliserEmail } from "@/lib/covoit/session";
import { BLOCAGE_MS, ECHECS_MAX, hacherMotDePasse, MESSAGE_IDENTIFIANTS, verifierMotDePasse } from "@/lib/covoit/motDePasse";
import { lireAuth, noterEchecs } from "@/lib/server/covoit/stockage";
import { enveloppe, erreur, poserSession } from "@/lib/server/covoit/service";

export const dynamic = "force-dynamic";

/** Essais par adresse IP et par instance, sur un quart d'heure (approximatif, voulu). */
const PLAFOND_IP = 30;
const FENETRE_MS = 15 * 60 * 1000;
const essais = new Map<string, number[]>();

/** Une empreinte factice : une adresse inconnue coûte le même temps qu'une connue. */
let leurre: Promise<string> | null = null;

/**
 * POST { email, motDePasse } : connexion ordinaire. Le message d'échec est le
 * même que l'adresse existe ou non. 5 échecs de suite bloquent le compte
 * 15 min (« Mot de passe oublié » reste ouvert : il passe par l'e-mail).
 */
export async function POST(req: Request) {
  return enveloppe(async () => {
    const corps = (await req.json().catch(() => null)) as { email?: unknown; motDePasse?: unknown } | null;
    const email = normaliserEmail(corps?.email);
    const mdp = typeof corps?.motDePasse === "string" ? corps.motDePasse : "";
    if (!email || !mdp || mdp.length > 200) return erreur(400, MESSAGE_IDENTIFIANTS);

    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";
    const maintenant = Date.now();
    const recents = (essais.get(ip) ?? []).filter((t) => maintenant - t < FENETRE_MS);
    if (recents.length >= PLAFOND_IP) return erreur(429, "Trop d'essais. Réessayez dans un quart d'heure.");
    recents.push(maintenant);
    essais.set(ip, recents);
    if (essais.size > 5000) essais.clear();

    const auth = await lireAuth(email);
    if (auth?.bloqueJusqu && auth.bloqueJusqu > maintenant) {
      const min = Math.ceil((auth.bloqueJusqu - maintenant) / 60_000);
      return erreur(429, `Trop d'essais sur ce compte. Réessayez dans ${min} min, ou utilisez « Mot de passe oublié ».`);
    }
    if (!auth?.mdpHash) {
      leurre ??= hacherMotDePasse("leurre-semur-montbard");
      await verifierMotDePasse(mdp, await leurre);
      return erreur(400, MESSAGE_IDENTIFIANTS);
    }
    if (!(await verifierMotDePasse(mdp, auth.mdpHash))) {
      const echecs = auth.echecs + 1;
      await noterEchecs(auth.id, echecs >= ECHECS_MAX ? 0 : echecs, echecs >= ECHECS_MAX ? maintenant + BLOCAGE_MS : null);
      console.log(JSON.stringify({ tag: "getgents:semur-montbard", event: "mdp_refuse", bloque: echecs >= ECHECS_MAX }));
      return erreur(400, MESSAGE_IDENTIFIANTS);
    }
    if (auth.echecs || auth.bloqueJusqu) await noterEchecs(auth.id, 0, null);
    return poserSession(NextResponse.json({ ok: true }), auth.id, auth.sessionVersion);
  });
}
