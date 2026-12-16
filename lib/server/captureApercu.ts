import type { Browser } from "puppeteer-core";
import { adresseAutorisee, DELAI_CAPTURE_MS, DELAI_RESEAU_MS, HAUTEUR_CAPTURE, LARGEUR_CAPTURE } from "@/lib/apercuCapture";

/**
 * Capture d'une page dans un vrai Chromium, côté serveur (aperçu du lien).
 *
 * Sur Vercel : `@sparticuz/chromium` (binaire compressé dans le paquet,
 * extrait dans /tmp au premier appel). En local : `CHROMIUM_CAPTURE`, sinon le
 * Chromium de Playwright installé dans l'environnement de l'agent.
 *
 * Le document est servi au navigateur sous la même CSP `sandbox` que chez un
 * lecteur (origine opaque) ; toute autre requête passe par `adresseAutorisee`.
 */

const ORIGINE_CAPTURE = "https://capture.getgents.invalid/";
const DELAI_FERMETURE_MS = 3_000;

async function lancer(): Promise<Browser> {
  const puppeteer = await import("puppeteer-core");
  if (process.env.VERCEL) {
    const chromium = (await import("@sparticuz/chromium")).default;
    // Le paquet ne fournit QUE « chrome-headless-shell » (ses `args` portent
    // `--headless='shell'`) : `headless: true` y ajoutait `--headless=new`, mode
    // que ce binaire ne connaît pas (doc du paquet). Vécu le 16/12 : capture
    // jamais aboutie sur Vercel, fonction coupée à 60 s.
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: "shell",
      defaultViewport: { width: LARGEUR_CAPTURE, height: HAUTEUR_CAPTURE },
    });
  }
  return puppeteer.launch({
    executablePath: process.env.CHROMIUM_CAPTURE ?? "/opt/pw-browsers/chromium",
    args: ["--no-sandbox", "--headless=new"],
    headless: true,
    defaultViewport: { width: LARGEUR_CAPTURE, height: HAUTEUR_CAPTURE },
  });
}

export type ResultatCapture = { ok: true; png: Buffer } | { ok: false; raison: "vide" | "delai" | "erreur"; detail?: string };

type Resultat<T> = { ok: true; valeur: T } | { ok: false; raison: "vide" | "delai" | "erreur"; detail?: string };

/**
 * Ouvre le document dans un Chromium isolé, attend le calme du réseau, puis
 * passe la main à `lire`. Le navigateur est fermé quand le TRAVAIL finit —
 * même s'il finit après la minuterie (sinon il resterait ouvert). Ne lève
 * jamais.
 */
async function ouvrirDocument<T>(html: string, cspDocument: string, lire: (page: import("puppeteer-core").Page) => Promise<Resultat<T>>): Promise<Resultat<T>> {
  let navigateur: Browser | null = null;
  const minuterie = new Promise<Resultat<T>>((r) => setTimeout(() => r({ ok: false, raison: "delai" }), DELAI_CAPTURE_MS));
  const travail = (async (): Promise<Resultat<T>> => {
    navigateur = await lancer();
    const page = await navigateur.newPage();
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const url = req.url();
      if (url === ORIGINE_CAPTURE)
        return void req.respond({ status: 200, contentType: "text/html; charset=utf-8", headers: { "Content-Security-Policy": cspDocument }, body: html });
      if (adresseAutorisee(url)) return void req.continue();
      return void req.abort("blockedbyclient");
    });
    await page.goto(ORIGINE_CAPTURE, { waitUntil: "load", timeout: DELAI_CAPTURE_MS - 4_000 });
    await page.waitForNetworkIdle({ idleTime: 500, timeout: DELAI_RESEAU_MS }).catch(() => undefined);
    return lire(page);
  })().catch((e: Error) => ({ ok: false as const, raison: "erreur" as const, detail: e.message.slice(0, 200) }));
  // `close()` peut ne JAMAIS rendre la main sur un Chromium bloqué (FAQ de
  // `@sparticuz/chromium`) : on lui laisse 3 s, puis on tue le processus.
  // Sans cette borne, une capture en erreur attendait la fermeture sans fin.
  const fermer = travail.finally(async () => {
    const n = navigateur as Browser | null;
    if (!n) return;
    const ferme = await Promise.race([
      n.close().then(() => true, () => false),
      new Promise<false>((r) => setTimeout(() => r(false), DELAI_FERMETURE_MS)),
    ]);
    if (!ferme) n.process()?.kill("SIGKILL");
  });
  const r = await Promise.race([travail, minuterie]);
  if (r.ok || r.raison !== "delai") await fermer;
  return r;
}

/** Capture le haut de la page (1200 × 630, à l'échelle 2). Ne lève jamais. */
export async function capturerDocument(html: string, cspDocument: string): Promise<ResultatCapture> {
  const r = await ouvrirDocument(html, cspDocument, async (page) => {
    // Une page qui n'a rien dessiné (React en échec, script bloqué) : pas d'aperçu plutôt qu'une carte blanche.
    const visible = await page.evaluate(() => {
      const b = document.body;
      if (!b) return false;
      if ((b.innerText || "").trim().length > 0) return true;
      return !!b.querySelector("img, svg, canvas, video, picture");
    });
    if (!visible) return { ok: false, raison: "vide" };
    // Échelle 2 (2400 × 1260), réduite par `vignetteAvecCapture` : le texte de
    // la page reste net une fois l'image affichée en petit par la messagerie.
    await page.setViewport({ width: LARGEUR_CAPTURE, height: HAUTEUR_CAPTURE, deviceScaleFactor: 2 });
    await new Promise((r) => setTimeout(r, 300));
    const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: LARGEUR_CAPTURE, height: HAUTEUR_CAPTURE } });
    return { ok: true, valeur: Buffer.from(png) };
  });
  return r.ok ? { ok: true, png: r.valeur } : r;
}

/**
 * Texte RENDU d'un document (page publique, lisible par les moteurs) : ce que
 * le lecteur voit une fois le JavaScript exécuté — une page qui dessine tout
 * depuis un bloc de données n'a presque rien dans son HTML. Les blocs repliés
 * (`<details>`, onglets cachés par `display:none`) ne sont PAS dans
 * `innerText` : ils sont ouverts avant la lecture. Ne lève jamais.
 */
export async function lireTexteRendu(html: string, cspDocument: string): Promise<{ ok: true; texte: string } | { ok: false; raison: "vide" | "delai" | "erreur"; detail?: string }> {
  const r = await ouvrirDocument(html, cspDocument, async (page) => {
    const texte = await page.evaluate(() => {
      const b = document.body;
      if (!b) return "";
      b.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
      // Panneaux cachés (onglets) : rendus visibles le temps de la lecture, pour
      // garder l'ordre du document et les sauts de ligne de `innerText`.
      b.querySelectorAll<HTMLElement>("body *").forEach((el) => {
        if (el.closest("script, style, noscript, template")) return;
        if (getComputedStyle(el).display === "none") el.style.setProperty("display", "block", "important");
      });
      return b.innerText || "";
    });
    return texte.trim() ? { ok: true, valeur: texte } : { ok: false, raison: "vide" };
  });
  return r.ok ? { ok: true, texte: r.valeur } : r;
}

/**
 * Image d'aperçu d'une page PUBLIQUE (`/p/<adresse>`) : l'élément que la page
 * désigne par `data-getgents-apercu` (une carte, un graphique), sinon le haut
 * de la page. Un élément dans un onglet caché est montré le temps de la
 * capture ; il est pris en entier, à l'échelle 2 (net une fois réduit). Ne
 * lève jamais.
 */
export async function capturerApercuPublic(html: string, cspDocument: string): Promise<{ ok: true; png: Buffer; element: boolean } | { ok: false; raison: "vide" | "delai" | "erreur"; detail?: string }> {
  const r = await ouvrirDocument(html, cspDocument, async (page) => {
    const marque = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("[data-getgents-apercu]");
      if (!el) return false;
      for (let n: HTMLElement | null = el; n && n !== document.body; n = n.parentElement) {
        n.removeAttribute("hidden");
        if (getComputedStyle(n).display === "none") n.style.setProperty("display", "block", "important");
      }
      // Barres collantes (menus, bandeaux) : elles recouvriraient l'élément sur la capture.
      document.querySelectorAll<HTMLElement>("body *").forEach((n) => {
        const pos = getComputedStyle(n).position;
        if (pos !== "fixed" && pos !== "sticky") return;
        if (n.contains(el)) n.style.setProperty("position", "static", "important");
        else if (!el.contains(n)) n.style.setProperty("display", "none", "important");
      });
      el.scrollIntoView({ block: "start" });
      return true;
    });
    if (marque) {
      await page.setViewport({ width: LARGEUR_CAPTURE, height: HAUTEUR_CAPTURE, deviceScaleFactor: 2 });
      await new Promise((r) => setTimeout(r, 300));
      const el = await page.$("[data-getgents-apercu]");
      const boite = el ? await el.boundingBox() : null;
      if (el && boite && boite.width > 20 && boite.height > 20) {
        const png = await el.screenshot({ type: "png" });
        return { ok: true, valeur: { png: Buffer.from(png), element: true } };
      }
      await page.setViewport({ width: LARGEUR_CAPTURE, height: HAUTEUR_CAPTURE, deviceScaleFactor: 1 });
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    const visible = await page.evaluate(() => !!document.body && ((document.body.innerText || "").trim().length > 0 || !!document.body.querySelector("img, svg, canvas, video, picture")));
    if (!visible) return { ok: false, raison: "vide" };
    const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: LARGEUR_CAPTURE, height: HAUTEUR_CAPTURE } });
    return { ok: true, valeur: { png: Buffer.from(png), element: false } };
  });
  return r.ok ? { ok: true, ...r.valeur } : r;
}
