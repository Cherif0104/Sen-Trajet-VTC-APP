import { computeDocTotals } from "./totals";

/**
 * Remise (montant HT) qui amène le devis au total TTC convenu, lignes inchangées. Le total obtenu
 * peut différer d'un franc à cause de l'arrondi de la TVA : on garde la remise la plus proche.
 */
export function discountForTarget(items: { quantity: number; unitPrice: number }[], taxRate: number, targetTtc: number) {
  const gross = computeDocTotals(items, taxRate, null);
  if (targetTtc <= 0) return { ok: false as const, error: "Le montant proposé doit être positif." };
  if (targetTtc > gross.total) return { ok: false as const, error: `Le montant ne peut pas dépasser le total sans remise (${gross.total} FCFA) : modifiez plutôt les lignes du devis.` };
  const base = gross.subtotal - Math.round((targetTtc * 100) / (100 + taxRate));
  let best = { amount: Math.max(0, base), diff: Infinity };
  for (let d = Math.max(0, base - 3); d <= Math.min(gross.subtotal, base + 3); d++) {
    const diff = Math.abs(computeDocTotals(items, taxRate, { pct: null, amount: d }).total - targetTtc);
    if (diff < best.diff) best = { amount: d, diff };
  }
  return { ok: true as const, discount: best.amount, totals: computeDocTotals(items, taxRate, { pct: null, amount: best.amount, label: "Remise négociée" }) };
}
