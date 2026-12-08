import type { PayoutRates, SiteSettings } from "./site-content";

type PartnerRates = { vatRate: number | null; withholdingPct: number | null } | null | undefined;

/**
 * Taux applicables à un paiement versé à un partenaire : ceux du partenaire s'ils sont renseignés,
 * sinon ceux des paramètres pour la nature du paiement. Une caution n'est jamais taxée.
 */
export function payoutRates(category: string, settings: SiteSettings["payouts"], partner?: PartnerRates): PayoutRates {
  if (category === "caution") return { vatRate: 0, withholdingPct: 0 };
  const base = settings[category as keyof SiteSettings["payouts"]] ?? { vatRate: 0, withholdingPct: 0 };
  return { vatRate: partner?.vatRate ?? base.vatRate, withholdingPct: partner?.withholdingPct ?? base.withholdingPct };
}

/** Montant convenu → TVA ajoutée, retenue déduite, montant réellement versé. */
export function payoutBreakdown(base: number, rates: PayoutRates) {
  const vat = Math.round((base * rates.vatRate) / 100);
  const withholding = Math.round((base * rates.withholdingPct) / 100);
  return { base, vat, withholding, net: base + vat - withholding };
}

export function ratesLabel(r: PayoutRates) {
  const parts = [r.vatRate ? `TVA ${r.vatRate} %` : "sans TVA", r.withholdingPct ? `retenue ${r.withholdingPct} %` : null];
  return parts.filter(Boolean).join(", ");
}
