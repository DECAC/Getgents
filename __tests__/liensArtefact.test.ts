import vm from "vm";
import { AMORCE_ARTEFACT } from "@/lib/documentArtefact";

/**
 * Liens vers une autre origine (09/12) : dans le cadre d'une page partagée, un
 * lien sans `target` naviguait DANS le cadre, que la CSP de Getgents
 * (`frame-src`) bloque — « Classic CV (PDF) » ouvrait une page cassée.
 * L'amorce les ouvre dans un nouvel onglet. Vérifié aussi au navigateur.
 */

type Clic = {
  defaultPrevented: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: unknown;
  preventDefault: () => void;
};

const ORIGINE = "https://www.getgents-pages.com/api/contenu/abc";

function amorce() {
  let clic: ((e: Clic) => void) | null = null;
  const ouverts: string[] = [];
  const documentStub = {
    documentElement: { getAttribute: () => "en" },
    addEventListener: (type: string, f: (e: Clic) => void) => {
      if (type === "click") clic = f;
    },
    querySelectorAll: () => [],
  };
  const win: Record<string, unknown> = {
    parent: { postMessage: () => {} },
    document: documentStub,
    location: new URL(ORIGINE),
    URL,
    addEventListener: () => {},
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: () => null },
    setTimeout: () => 0,
    open: (u: string) => ouverts.push(u),
    Promise,
    Object,
    Array,
    String,
    Error,
    JSON,
  };
  win.window = win;
  vm.runInNewContext(AMORCE_ARTEFACT.replace(/^<script>/, "").replace(/<\/script>$/, ""), win);

  /** Clique sur un lien ; rend ce qui a été ouvert et si la navigation a été empêchée. */
  function cliquer(href: string, opts: { target?: string; deja?: boolean; ctrl?: boolean } = {}) {
    const lien = {
      href: new URL(href, ORIGINE).href,
      getAttribute: (n: string) => (n === "target" ? (opts.target ?? null) : null),
    };
    let empeche = false;
    const e: Clic = {
      defaultPrevented: opts.deja === true,
      button: 0,
      metaKey: false,
      ctrlKey: opts.ctrl === true,
      shiftKey: false,
      altKey: false,
      target: { closest: (sel: string) => (sel === "a[href]" ? lien : null) },
      preventDefault: () => {
        empeche = true;
      },
    };
    ouverts.length = 0;
    clic!(e);
    return { ouvert: [...ouverts], empeche };
  }
  return { cliquer, aUnEcouteur: () => clic !== null };
}

describe("amorce : liens vers une autre origine", () => {
  it("écoute les clics", () => {
    expect(amorce().aUnEcouteur()).toBe(true);
  });

  it("ouvre dans un nouvel onglet un fichier joint servi par le stockage (le cas vécu)", () => {
    const url = "https://projet.supabase.co/storage/v1/object/sign/pages-fichiers/p/cv.pdf?token=x";
    expect(amorce().cliquer(url)).toEqual({ ouvert: [url], empeche: true });
  });

  it("fait de même pour _top et _parent, que le cadre ne peut pas suivre", () => {
    const a = amorce();
    expect(a.cliquer("https://example.org/", { target: "_top" }).empeche).toBe(true);
    expect(a.cliquer("https://example.org/", { target: "_parent" }).empeche).toBe(true);
  });

  it("ne touche ni aux liens qui ouvrent déjà un onglet, ni au domaine du document, ni aux ancres", () => {
    const a = amorce();
    expect(a.cliquer("https://example.org/", { target: "_blank" })).toEqual({ ouvert: [], empeche: false });
    expect(a.cliquer("autre.html")).toEqual({ ouvert: [], empeche: false });
    expect(a.cliquer("#bas")).toEqual({ ouvert: [], empeche: false });
  });

  it("laisse passer mailto:, tel: et les clics que la page gère elle-même", () => {
    const a = amorce();
    expect(a.cliquer("mailto:x@example.com").empeche).toBe(false);
    expect(a.cliquer("tel:+33100000000").empeche).toBe(false);
    expect(a.cliquer("https://example.org/", { deja: true }).empeche).toBe(false);
    expect(a.cliquer("https://example.org/", { ctrl: true }).empeche).toBe(false);
  });
});
