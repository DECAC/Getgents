/**
 * Sérialise une valeur pour une balise <script type="application/ld+json">.
 *
 * `JSON.stringify` laisse « < » tel quel : un texte contenant « </script> »
 * fermerait la balise et le reste serait lu comme du HTML. On échappe donc
 * « < », « > », « & » et les séparateurs U+2028/U+2029 en séquences \uXXXX,
 * que tout lecteur JSON relit à l'identique.
 */
export function jsonPourScript(valeur: unknown): string {
  return JSON.stringify(valeur)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
