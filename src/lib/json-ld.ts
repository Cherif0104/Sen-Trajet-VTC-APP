/** Sérialise des données structurées pour un <script type="application/ld+json"> sans permettre d'en sortir. */
export function jsonLdHtml(data: unknown) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
