export type ParsedLine = { label: string; quantity: number; unitPrice: number };

/** Montant en FCFA tel que saisi : « 150 000 », « 150.000 » ou « 150000 » valent 150 000. */
export const parseAmount = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  return digits ? Number(digits) : NaN;
};

/**
 * Lignes d'un devis ou d'une facture. Une ligne entièrement vide est ignorée ;
 * une ligne commencée doit avoir sa désignation et son prix.
 */
export function parseLines(labels: string[], qty: string[], prices: string[]): { items: ParsedLine[]; error: string | null } {
  const items: ParsedLine[] = [];
  for (let i = 0; i < labels.length; i++) {
    const label = (labels[i] ?? "").trim();
    const priceRaw = (prices[i] ?? "").trim();
    if (!label && !priceRaw) continue;
    const n = i + 1;
    if (!label) return { items, error: `Ligne ${n} : indiquez la désignation (ex. « Location Toyota Hiace avec chauffeur — 1 journée »).` };
    if (!priceRaw) return { items, error: `Ligne ${n} (« ${label} ») : indiquez le prix unitaire HT.` };
    const unitPrice = parseAmount(priceRaw);
    const quantity = Number((qty[i] ?? "").trim().replace(",", ".") || "1");
    if (!Number.isFinite(unitPrice)) return { items, error: `Ligne ${n} (« ${label} ») : prix invalide.` };
    if (!Number.isFinite(quantity) || quantity <= 0) return { items, error: `Ligne ${n} (« ${label} ») : quantité invalide.` };
    items.push({ label: label.slice(0, 300), quantity, unitPrice });
  }
  if (!items.length) return { items, error: "Renseignez au moins une ligne : la désignation et le prix unitaire HT." };
  return { items, error: null };
}
