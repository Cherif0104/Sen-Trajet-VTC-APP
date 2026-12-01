import { describe, expect, it } from "vitest";
import { computeDocTotals, grossOf } from "@/lib/totals";

const items = [{ quantity: 2, unitPrice: 100_000 }, { quantity: 1, unitPrice: 50_000 }];

describe("remise sur devis et facture", () => {
  it("sans remise, identique au calcul habituel", () => {
    expect(computeDocTotals(items, 18)).toMatchObject({ subtotal: 250_000, taxAmount: 45_000, total: 295_000, discountAmount: 0, discountPct: null });
  });
  it("remise en pourcentage déduite avant TVA", () => {
    const t = computeDocTotals(items, 18, { pct: 10, amount: null, label: "Remise client fidèle" });
    expect(t).toMatchObject({ discountAmount: 25_000, subtotal: 225_000, taxAmount: 40_500, total: 265_500, discountPct: 10, discountLabel: "Remise client fidèle" });
    expect(grossOf(t)).toBe(250_000);
  });
  it("remise en montant fixe, jamais supérieure au total", () => {
    expect(computeDocTotals(items, 0, { pct: null, amount: 30_000 })).toMatchObject({ subtotal: 220_000, total: 220_000 });
    expect(computeDocTotals(items, 18, { pct: null, amount: 999_999 })).toMatchObject({ subtotal: 0, total: 0, discountAmount: 250_000 });
  });
});
