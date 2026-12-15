import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EDITEUR } from "@/lib/legal";
import { descriptionPublique, iconeDeLaPage } from "@/lib/pagePublique";
import { dateLisible } from "@/lib/langueLecteur";
import { baseUrl } from "@/lib/server/apercuLien";
import { pagePubliqueParAdresse } from "@/lib/server/pagesPubliques";
import { signalementsActifs } from "@/lib/server/signalementsPages";
import CadrePublic from "./CadrePublic";
import styles from "./public.module.css";

/**
 * Page PUBLIQUE et INDEXABLE (`/p/<adresse>`, migration 048).
 *
 * Le document reste servi dans un cadre isolé (même `sandbox` qu'un lien
 * privé) ; ce que lisent les moteurs est le TEXTE rendu de la page, écrit
 * ici côté serveur sous le cadre. L'ÉDITEUR de la page est nommé en pied
 * (pas en tête : exigence de l'éditeur, 15/12), avec les mentions légales de l'hébergeur et un moyen de signaler
 * un contenu. Dépubliée (ou plateforme fermée, ou page protégée) : 404 à la
 * requête suivante — rien n'est mis en cache.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata(props: { params: Promise<{ adresse: string }> }): Promise<Metadata> {
  const { adresse } = await props.params;
  const pub = await pagePubliqueParAdresse(adresse).catch(() => null);
  if (!pub) return { title: "Page introuvable · Getgents Pages", robots: { index: false, follow: false } };
  const url = `${baseUrl()}/p/${pub.adresse}`;
  const description = descriptionPublique(pub.texte) || `Page publiée par ${pub.editeur}.`;
  // La version dans l'adresse : WhatsApp et LinkedIn gardent l'image en cache PAR ADRESSE.
  const image = { url: `${baseUrl()}/api/public/${pub.adresse}/image?v=${pub.page.version}`, width: 1200, height: 630, alt: pub.page.titre };
  // L'icône d'onglet déclarée par la page (data: seulement), sinon celle de Getgents.
  const icone = pub.page.format === "html" ? iconeDeLaPage(pub.page.contenu) : null;
  return {
    metadataBase: new URL(baseUrl()),
    ...(icone ? { icons: { icon: [{ url: icone }], shortcut: [{ url: icone }] } } : {}),
    title: pub.page.titre,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    authors: [{ name: pub.editeur }],
    openGraph: { title: pub.page.titre, description, url, siteName: "Getgents Pages", type: "article", locale: "fr_FR", images: [image] },
    twitter: { card: "summary_large_image", title: pub.page.titre, description, images: [image.url] },
  };
}

export default async function PagePublique(props: { params: Promise<{ adresse: string }> }) {
  const { adresse } = await props.params;
  const pub = await pagePubliqueParAdresse(adresse).catch(() => null);
  if (!pub) notFound();
  const signalements = await signalementsActifs(pub.page.id).catch(() => false);
  const maj = dateLisible(pub.page.updatedAt, "fr");
  const paragraphes = pub.texte.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  return (
    <div className={styles.page}>
      <header className={styles.bandeau}>
        <h1 className={styles.titre}>{pub.page.titre}</h1>
        <span className={styles.meta}>
          {/* Pas de nom en tête (exigence de l'éditeur, 15/12) : l'éditeur reste nommé dans le pied. */}
          Mise à jour le {maj}
        </span>
      </header>

      <CadrePublic adresse={pub.adresse} titre={pub.page.titre} signalements={signalements} />

      {/* Même texte que le document du cadre, que les moteurs ne lisent pas
          comme le contenu de /p/. Masqué à l'écran (choix de l'éditeur, 15/12),
          gardé pour les moteurs et les lecteurs d'écran. */}
      <main className={styles.texte}>
        <h2>Version texte de la page</h2>
        <div lang="fr">
          {paragraphes.length ? (
            paragraphes.map((p, i) => (
              <p key={i}>
                {p.split("\n").map((l, j) => (
                  <span key={j}>
                    {j > 0 && <br />}
                    {l}
                  </span>
                ))}
              </p>
            ))
          ) : (
            <p>Cette page n&apos;a pas encore de version texte.</p>
          )}
        </div>
      </main>

      <footer className={styles.pied}>
        <p>
          Page publiée par <strong>{pub.editeur}</strong>, sous sa responsabilité. Getgents Pages l&apos;héberge et n&apos;en vérifie pas le contenu.
        </p>
        <nav aria-label="Informations légales">
          <Link href="/mentions-legales">Mentions légales</Link>
          <Link href="/cgu">Conditions d&apos;utilisation</Link>
          <Link href="/confidentialite">Confidentialité</Link>
          {/* Notification à l'hébergeur (LCEN) : adresse de contact de Getgents, sujet prérempli. */}
          <a href={`mailto:${EDITEUR.contact}?subject=${encodeURIComponent(`Signalement de la page publique /p/${pub.adresse}`)}`}>Signaler un contenu illicite</a>
        </nav>
      </footer>
    </div>
  );
}
