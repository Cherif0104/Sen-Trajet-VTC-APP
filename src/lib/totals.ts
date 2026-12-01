export function computeTotals(items: { quantity: number; unitPrice: number }[], taxRate: number) {
  const subtotal = Math.round(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0));
  const taxAmount = Math.round((subtotal * taxRate) / 100);
  return { subtotal, taxAmount, total: subtotal + taxAmount };
}

export type Discount = { pct: number | null; amount: number | null; label?: string | null };

/**
 * Totaux d'un devis ou d'une facture avec remise : la remise (pourcentage ou montant fixe) se déduit
 * du total brut HT, la TVA porte sur le total net. `subtotal` est le total HT net de remise.
 */
export function computeDocTotals(items: { quantity: number; unitPrice: number }[], taxRate: number, discount?: Discount | null) {
  const gross = Math.round(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0));
  const pct = discount?.pct && discount.pct > 0 ? Math.min(discount.pct, 100) : null;
  const raw = pct !== null ? Math.round((gross * pct) / 100) : Math.max(0, Math.round(discount?.amount ?? 0));
  const discountAmount = Math.min(raw, gross);
  const subtotal = gross - discountAmount;
  const taxAmount = Math.round((subtotal * taxRate) / 100);
  return { subtotal, taxAmount, total: subtotal + taxAmount, discountAmount, discountPct: discountAmount ? pct : null, discountLabel: discountAmount ? discount?.label?.trim() || null : null };
}

export const grossOf = (d: { subtotal: number; discountAmount?: number | null }) => d.subtotal + (d.discountAmount ?? 0);
