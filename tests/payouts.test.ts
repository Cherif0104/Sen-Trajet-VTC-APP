import { describe, expect, it } from "vitest";
import { payoutBreakdown, payoutRates } from "@/lib/payouts";
import { DEFAULT_SETTINGS } from "@/lib/site-content";
import { buildEntries, type Sources } from "@/lib/accounting";

describe("paiements aux partenaires", () => {
  it("aucune TVA ni retenue par défaut", () => {
    for (const c of ["reversement", "traite", "avance", "commission"]) expect(payoutRates(c, DEFAULT_SETTINGS.payouts)).toEqual({ vatRate: 0, withholdingPct: 0 });
    expect(payoutBreakdown(800_000, payoutRates("reversement", DEFAULT_SETTINGS.payouts))).toEqual({ base: 800_000, vat: 0, withholding: 0, net: 800_000 });
  });

  it("le taux du partenaire l'emporte, la caution n'est jamais taxée", () => {
    const settings = { ...DEFAULT_SETTINGS.payouts, reversement: { vatRate: 18, withholdingPct: 5 } };
    expect(payoutRates("reversement", settings)).toEqual({ vatRate: 18, withholdingPct: 5 });
    expect(payoutRates("reversement", settings, { vatRate: 0, withholdingPct: null })).toEqual({ vatRate: 0, withholdingPct: 5 });
    expect(payoutRates("caution", settings, { vatRate: 18, withholdingPct: 5 })).toEqual({ vatRate: 0, withholdingPct: 0 });
    expect(payoutBreakdown(100_000, { vatRate: 18, withholdingPct: 5 })).toEqual({ base: 100_000, vat: 18_000, withholding: 5_000, net: 113_000 });
  });

  it("l'écriture d'un paiement avec TVA et retenue est équilibrée", () => {
    const src: Sources = { openings: [], invoices: [], expenses: [], payables: [], revenues: [], payslips: [], payments: [{ id: "p1", direction: "decaissement", invoiceId: null, invoiceNumber: null, ownerName: "Partenaire", amount: 113_000, baseAmount: 100_000, taxAmount: 18_000, withholdingAmount: 5_000, method: "wave", paidAt: "2026-03-01" }] };
    const [e] = buildEntries(src);
    const debit = e.lines.reduce((s, l) => s + l.debit, 0);
    const credit = e.lines.reduce((s, l) => s + l.credit, 0);
    expect(debit).toBe(credit);
    expect(e.lines.find((l) => l.account === "622")?.debit).toBe(100_000);
    expect(e.lines.find((l) => l.account === "447")?.credit).toBe(5_000);
  });

  it("une échéance de loueur payée avec TVA solde le 401 et isole la TVA en 4452", () => {
    const src: Sources = {
      openings: [], invoices: [], payments: [], revenues: [], payslips: [],
      payables: [{ id: "y1", kind: "loyer", label: "Loyer", amount: 500_000, dueDate: "2026-03-05", status: "paye", paidAt: "2026-03-05", method: "wave", expenseId: "e1", supplierName: "Loueur" }],
      expenses: [{ id: "e1", category: "location_vehicule", label: "Loyer", amountHt: 500_000, taxAmount: 90_000, amountTtc: 590_000, spentAt: "2026-03-05", paymentMethod: "wave", status: "validee", missionId: null }],
    };
    const lines = buildEntries(src).flatMap((e) => e.lines);
    const bal = (acc: string) => lines.filter((l) => l.account === acc).reduce((s, l) => s + l.debit - l.credit, 0);
    expect(bal("401")).toBe(0);
    expect(bal("4452")).toBe(90_000);
    expect(bal("622")).toBe(500_000);
  });

  it("la retenue sur un loyer de loueur est due à l'État et réduit le versement", () => {
    const src: Sources = {
      openings: [], invoices: [], payments: [], revenues: [], payslips: [],
      payables: [{ id: "y1", kind: "loyer", label: "Loyer", amount: 500_000, dueDate: "2026-03-05", status: "paye", paidAt: "2026-03-05", method: "wave", expenseId: "e1", supplierName: "Loueur", withholdingAmount: 25_000 }],
      expenses: [{ id: "e1", category: "location_vehicule", label: "Loyer", amountHt: 500_000, taxAmount: 0, amountTtc: 500_000, spentAt: "2026-03-05", paymentMethod: "wave", status: "validee", missionId: null }],
    };
    const entries = buildEntries(src);
    for (const e of entries) expect(e.lines.reduce((s, l) => s + l.debit - l.credit, 0)).toBe(0);
    const lines = entries.flatMap((e) => e.lines);
    const bal = (acc: string) => lines.filter((l) => l.account === acc).reduce((s, l) => s + l.debit - l.credit, 0);
    expect(bal("401")).toBe(0);
    expect(bal("447")).toBe(-25_000);
    expect(bal("622")).toBe(500_000);
  });

  it("le forfait d'un propriétaire n'est comptabilisé qu'une fois, par son versement", () => {
    const src: Sources = {
      openings: [], invoices: [], expenses: [], revenues: [], payslips: [],
      payables: [{ id: "y2", kind: "forfait", label: "Forfait mars 2026", amount: 400_000, dueDate: "2026-03-05", status: "paye", paidAt: "2026-03-05", method: "wave", expenseId: null, supplierName: null, ownerId: "o1" }],
      payments: [{ id: "p2", direction: "decaissement", invoiceId: null, invoiceNumber: null, ownerName: "Propriétaire", amount: 400_000, baseAmount: 400_000, taxAmount: 0, withholdingAmount: 0, method: "wave", paidAt: "2026-03-05" }],
    };
    const lines = buildEntries(src).flatMap((e) => e.lines);
    expect(lines.filter((l) => l.account === "622").reduce((s, l) => s + l.debit, 0)).toBe(400_000);
    expect(lines.some((l) => l.account === "401")).toBe(false);
  });
});
