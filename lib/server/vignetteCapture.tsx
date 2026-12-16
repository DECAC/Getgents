import sharp from "sharp";

/**
 * Vignette d'un lien AVEC la capture de la page (option par page, 25/11) :
 * la capture SEULE, bord à bord, en 1200 × 630 — ni carte, ni fond coloré,
 * ni étiquette, ni bouton (16/12, demande de l'éditeur : le décor « pages
 * empilées » réduisait la page à 60 % de l'image et la rendait illisible
 * dans WhatsApp). C'est la MÊME image pour tous les liens de la page, celle
 * que l'auteur voit dans la fiche avant d'activer l'option.
 *
 * La capture est prise à l'échelle 2 (2400 × 1260) et RÉDUITE ici : texte net.
 * Une capture plus ancienne (1200 × 630) passe telle quelle. PNG compressé au
 * maximum : une image trop lourde n'est pas affichée par certaines
 * messageries.
 */

export const TAILLE_VIGNETTE = { width: 1200, height: 630 };

export async function vignetteAvecCapture(png: Buffer): Promise<Response> {
  const image = await sharp(png)
    .resize(TAILLE_VIGNETTE.width, TAILLE_VIGNETTE.height, { fit: "cover", position: "top" })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  return new Response(new Uint8Array(image), {
    headers: { "Content-Type": "image/png", "Content-Length": String(image.length) },
  });
}
