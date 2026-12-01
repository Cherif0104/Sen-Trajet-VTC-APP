import { describe, expect, it } from "vitest";
import { balanceSheet, buildEntries, cashFlow, entryTotals, incomeStatement, isBalanced, ledger, type Sources } from "@/lib/accounting";

const empty: Sources = { openings: [], invoices: [], payments: [], expenses: [], payables: [], revenues: [], payslips: [] };

const sample: Sources = {
  ...empty,
  openings: [
    { id: "o1", accountCode: "571", label: "Caisse", debit: 100_000, credit: 0, entryDate: "2026-01-01" },
    { id: "o2", accountCode: "101", label: "Capital", debit: 0, credit: 100_000, entryDate: "2026-01-01" },
  ],
  invoices: [
    { id: "i1", number: "FAC-1", status: "partielle", subtotal: 100_000, taxAmount: 18_000, total: 118_000, issuedAt: "2026-02-01" },
    { id: "i2", number: "FAC-2", status: "brouillon", subtotal: 50_000, taxAmount: 9_000, total: 59_000, issuedAt: null },
  ],
  payments: [
    { id: "p1", direction: "encaissement", invoiceId: "i1", invoiceNumber: "FAC-1", ownerName: null, amount: 50_000, method: "wave", paidAt: "2026-02-05" },
    { id: "p2", direction: "decaissement", invoiceId: null, invoiceNumber: null, ownerName: "Moussa", amount: 20_000, method: "virement", paidAt: "2026-02-10" },
  ],
  expenses: [
    { id: "e1", category: "carburant", label: "Gasoil", amountHt: 30_000, taxAmount: 0, amountTtc: 30_000, spentAt: "2026-02-02", paymentMethod: "especes", status: "validee", missionId: null },
    { id: "e2", category: "commission_coxeur", label: "Coxeur", amountHt: 2_000, taxAmount: 0, amountTtc: 2_000, spentAt: "2026-02-02", paymentMethod: null, status: "sans_justificatif", missionId: "m1" },
    { id: "e3", category: "entretien", label: "Vidange", amountHt: 10_000, taxAmount: 1_800, amountTtc: 11_800, spentAt: "2026-02-03", paymentMethod: "especes", status: "a_valider", missionId: null },
    { id: "e4", category: "location_vehicule", label: "Loyer Hiace", amountHt: 40_000, taxAmount: 0, amountTtc: 40_000, spentAt: "2026-02-15", paymentMethod: "virement", status: "validee", missionId: null },
    { id: "e5", category: "entretien", label: "Pneus", amountHt: 10_000, taxAmount: 1_800, amountTtc: 11_800, spentAt: "2026-02-04", paymentMethod: "orange_money", status: "validee", missionId: null },
  ],
  payables: [
    { id: "y1", kind: "loyer", label: "Loyer février", amount: 40_000, dueDate: "2026-02-10", status: "paye", paidAt: "2026-02-15", method: "virement", expenseId: "e4", supplierName: "Loueur" },
    { id: "y2", kind: "caution", label: "Caution", amount: 80_000, dueDate: "2026-01-15", status: "paye", paidAt: "2026-01-15", method: "especes", expenseId: null, supplierName: "Loueur" },
    { id: "y3", kind: "loyer", label: "Loyer mars", amount: 40_000, dueDate: "2026-03-10", status: "a_payer", paidAt: null, method: null, expenseId: null, supplierName: "Loueur" },
  ],
  revenues: [{ id: "r1", missionId: "m1", missionRef: "MIS-1", kind: "places", label: "Places", amount: 95_500, paymentMethod: "especes", receivedAt: "2026-02-02" }],
  payslips: [{ id: "s1", period: "2026-02", employeeName: "Awa", advances: 5_000, paidAt: "2026-02-28", status: "paye" }],
};

describe("comptabilité automatique", () => {
  const entries = buildEntries(sample);

  it("chaque écriture d'opération est équilibrée et le total général aussi", () => {
    for (const e of entries.filter((x) => x.journal !== "AN")) {
      const t = entryTotals(e);
      expect(t.debit, e.label).toBe(t.credit);
    }
    expect(isBalanced(entries).gap).toBe(0);
  });

  it("ignore les brouillons et les dépenses non validées", () => {
    expect(entries.some((e) => e.key === "inv:i2")).toBe(false);
    expect(entries.some((e) => e.key === "exp:e3")).toBe(false);
  });

  it("garde la dépense sans reçu, signalée, payée en caisse par défaut", () => {
    const e = entries.find((x) => x.key === "exp:e2")!;
    expect(e.unjustified).toBe(true);
    expect(e.journal).toBe("CA");
    expect(e.lines).toEqual([
      { account: "632", debit: 2_000, credit: 0 },
      { account: "571", debit: 0, credit: 2_000 },
    ]);
  });

  it("solde la dette fournisseur au paiement d'une échéance sans compter la charge deux fois", () => {
    expect(entries.find((x) => x.key === "exp:e4")!.lines[0]).toEqual({ account: "401", debit: 40_000, credit: 0 });
    expect(ledger(entries.filter((e) => e.date <= "2026-02-28"), "401").at(-1)!.balance).toBe(0);
    expect(ledger(entries.filter((e) => e.date <= "2026-02-28"), "622").at(-1)!.balance).toBe(60_000);
  });

  it("calcule le résultat, la TVA et numérote par journal et par mois", () => {
    const inc = incomeStatement(entries.filter((e) => e.date >= "2026-02-01" && e.date <= "2026-02-28"));
    expect(inc.totalProducts).toBe(195_500);
    expect(inc.totalCharges).toBe(30_000 + 2_000 + 40_000 + 20_000 + 10_000 + 5_000);
    expect(inc.unjustified).toBe(2_000);
    expect(entries.find((x) => x.key === "pay:p1")!.number).toBe("MM-2026-02-0002");
  });

  it("produit un bilan équilibré et une trésorerie cohérente", () => {
    const sheet = balanceSheet(entries, "2026-02-28");
    expect(sheet.balanced).toBe(true);
    const flow = cashFlow(entries, "2026-02-01", "2026-02-28");
    expect(flow.opening).toBe(100_000 - 80_000);
    expect(flow.closing).toBe(sheet.cash);
    expect(sheet.cash).toBe(20_000 + 50_000 - 20_000 - 30_000 - 2_000 - 40_000 - 11_800 + 95_500);
  });

  it("isole le résultat des exercices antérieurs", () => {
    const later = buildEntries({ ...sample, revenues: [...sample.revenues, { id: "r2", missionId: "m1", missionRef: "MIS-1", kind: "places", label: "Places", amount: 10_000, paymentMethod: "especes", receivedAt: "2027-01-05" }] });
    const sheet = balanceSheet(later, "2027-01-31");
    expect(sheet.balanced).toBe(true);
    expect(sheet.currentResult).toBe(10_000);
    expect(sheet.liabilities.equity.find((r) => r.account === "12")).toBeTruthy();
  });
});

describe("facturation d'une prestation", () => {
  it("les recettes déjà encaissées sont imputées sur la facture sans doubler le chiffre d'affaires", () => {
    const src: Sources = {
      ...empty,
      revenues: [{ id: "r1", missionId: "m9", missionRef: "MIS-9", kind: "location", label: "Acompte", amount: 50_000, paymentMethod: "wave", receivedAt: "2026-03-01" }],
      invoices: [{ id: "i9", number: "FAC-9", status: "partielle", subtotal: 100_000, taxAmount: 18_000, total: 118_000, issuedAt: "2026-03-05", missionId: "m9" }],
    };
    const entries = buildEntries(src);
    expect(isBalanced(entries).gap).toBe(0);
    const income = incomeStatement(entries);
    expect(income.totalProducts).toBe(100_000);
    const client = ledger(entries, "411").reduce((s, l) => s + l.debit - l.credit, 0);
    expect(client).toBe(68_000);
  });
});

describe("acompte sur devis", () => {
  it("crédite le compte client, puis la facture le solde sans toucher au chiffre d'affaires", () => {
    const src: Sources = {
      ...empty,
      invoices: [{ id: "i9", number: "FAC-9", status: "partielle", subtotal: 100_000, taxAmount: 18_000, total: 118_000, issuedAt: "2026-03-10" }],
      payments: [{ id: "a1", direction: "encaissement", invoiceId: null, invoiceNumber: null, quoteId: "q1", quoteNumber: "DEV-1", ownerName: null, amount: 35_400, method: "wave", paidAt: "2026-03-01" }],
    };
    const entries = buildEntries(src);
    const dep = entries.find((e) => e.key === "pay:a1")!;
    expect(dep.label).toBe("Acompte sur devis DEV-1");
    expect(dep.lines.find((l) => l.credit)?.account).toBe("411");
    expect(ledger(entries, "411").at(-1)?.balance).toBe(118_000 - 35_400);
    expect(ledger(entries, "706").at(-1)?.balance).toBe(-100_000);
  });
});
