export const CORRECTION_TYPES = [
  { value: "invoice", label: "Factures" },
  { value: "payment", label: "Paiements" },
  { value: "revenue", label: "Recettes de trajet" },
  { value: "expense", label: "Dépenses" },
  { value: "mission", label: "Missions et départs" },
  { value: "parcel", label: "Colis" },
  { value: "request", label: "Demandes" },
  { value: "quote", label: "Devis" },
] as const;
export type CorrectionType = (typeof CORRECTION_TYPES)[number]["value"];
export const isCorrectionType = (v: unknown): v is CorrectionType => CORRECTION_TYPES.some((t) => t.value === v);
