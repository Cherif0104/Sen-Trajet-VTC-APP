/** Partie de nom de fichier lisible partout : sans accents ni espaces, en majuscules (« Bio Parc Sàrl » → « BIO-PARC-SARL »). */
export function fileSlug(text: string | null | undefined, max = 40) {
  return (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

export const DRAFT_PREFIX = "BROUILLON-";
export const isDraftNumber = (n: string) => n.startsWith(DRAFT_PREFIX);

/**
 * Nom du fichier d'un devis ou d'une facture : numéro, puis client. Ex. « FAC-2026-00012_BIO-PARC.pdf ».
 * Un brouillon de facture n'a pas encore de numéro officiel : « FAC-BROUILLON-1A2B3C4D_BIO-PARC.pdf ».
 */
export function commercialFileName(kind: "devis" | "facture", number: string, client?: string | null) {
  const base = isDraftNumber(number) ? `${kind === "devis" ? "DEV" : "FAC"}-${number}` : number;
  const who = fileSlug(client);
  return `${base}${who ? `_${who}` : ""}.pdf`;
}

/** Rapport ou export : « SENTRAJET_SYNTHESE_2026-11-01_au_2026-11-30.pdf ». */
export function reportFileName(kind: string, from: string, to: string, ext: "pdf" | "csv") {
  return `SENTRAJET_${fileSlug(kind)}_${from}_au_${to}.${ext}`;
}

/** En-tête Content-Disposition compatible avec les navigateurs anciens (nom ASCII) et récents (nom UTF-8). */
export function contentDisposition(name: string, download: boolean) {
  const ascii = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
  return `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
