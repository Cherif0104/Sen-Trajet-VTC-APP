import type { CompanyBank, SiteSettings } from "./site-content";

export const COMPANY_FILE_CATEGORIES = [
  { value: "rccm", label: "Registre de commerce (RCCM)" },
  { value: "ninea", label: "Attestation NINEA" },
  { value: "statuts", label: "Statuts ou déclaration d'entreprise" },
  { value: "rib", label: "Relevé d'identité bancaire (RIB)" },
  { value: "attestation", label: "Attestation (fiscale, sociale, assurance…)" },
  { value: "presentation", label: "Plaquette ou présentation" },
  { value: "autre", label: "Autre document" },
] as const;
export type CompanyFileCategory = (typeof COMPANY_FILE_CATEGORIES)[number]["value"];
export const companyFileCategoryLabel = (v: string) => COMPANY_FILE_CATEGORIES.find((c) => c.value === v)?.label ?? "Document";

export const SHARE_DURATIONS = [
  { value: "7", label: "7 jours" },
  { value: "30", label: "30 jours" },
  { value: "90", label: "3 mois" },
  { value: "365", label: "1 an" },
] as const;

export type ShareLinkState = "actif" | "expire" | "revoque";
export const SHARE_LINK_STATES = [
  { value: "actif", label: "Actif", tone: "success" },
  { value: "expire", label: "Expiré", tone: "muted" },
  { value: "revoque", label: "Révoqué", tone: "danger" },
] as const;

export function shareLinkState(link: { expiresAt: Date | string; revokedAt: Date | string | null }, now = Date.now()): ShareLinkState {
  if (link.revokedAt) return "revoque";
  return new Date(link.expiresAt).getTime() <= now ? "expire" : "actif";
}

export const hasBank = (b: CompanyBank | null | undefined) => !!b && Object.values(b).some((v) => v.trim());

export const BANK_FIELDS: { key: keyof CompanyBank; label: string }[] = [
  { key: "bankName", label: "Banque" },
  { key: "accountHolder", label: "Titulaire du compte" },
  { key: "branch", label: "Agence" },
  { key: "rib", label: "RIB (code banque, guichet, compte, clé)" },
  { key: "iban", label: "IBAN" },
  { key: "swift", label: "Code SWIFT / BIC" },
];

/** Lignes renseignées seulement : une information absente n'est jamais remplacée par une valeur inventée. */
export function companyIdentityRows(s: SiteSettings): { label: string; value: string }[] {
  const c = s.company;
  return [
    { label: "Raison sociale", value: c.legalName },
    { label: "Nom commercial", value: "SENTRAJET PREMIUM" },
    { label: "Forme juridique", value: c.legalForm },
    { label: "RCCM", value: c.rccm },
    { label: "NINEA", value: c.ninea },
    { label: "Date de création", value: s.companyFile.foundedOn },
    { label: "Siège social", value: [c.address, c.city, c.address || c.city ? "Sénégal" : ""].filter(Boolean).join(", ") },
    { label: "Représentant légal", value: [c.representative, c.representativeTitle].filter(Boolean).join(", ") },
  ].filter((r) => r.value.trim());
}

export function companyContactRows(s: SiteSettings): { label: string; value: string }[] {
  const c = s.company;
  return [
    { label: "Téléphone", value: c.phone },
    { label: "Autres numéros", value: c.otherPhones },
    { label: "E-mail", value: c.email },
    { label: "Site internet", value: c.website },
    { label: "Zone d'intervention", value: c.serviceArea },
  ].filter((r) => r.value.trim());
}

export function bankRows(b: CompanyBank): { label: string; value: string }[] {
  return BANK_FIELDS.map((f) => ({ label: f.label, value: b[f.key] })).filter((r) => r.value.trim());
}

/** Ce qu'il reste à demander à la direction pour un dossier complet. */
export function missingCompanyInfo(s: SiteSettings, files: { category: string; isShared: boolean }[]): string[] {
  const c = s.company;
  const shared = new Set(files.filter((f) => f.isShared).map((f) => f.category));
  return [
    !c.rccm && "Numéro RCCM",
    !c.ninea && "Numéro NINEA",
    !c.legalForm && "Forme juridique",
    !(c.address && c.city) && "Adresse complète du siège",
    !c.representative && "Nom du représentant légal",
    !c.email && "E-mail de contact",
    !s.companyFile.foundedOn && "Date de création de l'entreprise",
    !s.companyFile.activities && "Description des activités (pour la fiche de présentation)",
    !hasBank(s.companyFile.bank) && "Coordonnées bancaires (RIB)",
    !shared.has("rccm") && "Copie du registre de commerce (PDF ou photo)",
    !shared.has("ninea") && "Copie de l'attestation NINEA",
  ].filter((x): x is string => !!x);
}
