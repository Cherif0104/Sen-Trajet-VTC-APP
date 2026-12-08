import { EXPENSE_ACCOUNT, accountClass, accountLabel, isTreasury, journalOf, treasuryAccount, type JournalCode } from "@/lib/syscohada";

export type Line = { account: string; debit: number; credit: number };
export type Entry = {
  key: string;
  number?: string;
  journal: JournalCode;
  date: string;
  label: string;
  lines: Line[];
  href?: string;
  unjustified?: boolean;
};

export type Sources = {
  openings: { id: string; accountCode: string; label: string; debit: number; credit: number; entryDate: string }[];
  invoices: { id: string; number: string; status: string; subtotal: number; taxAmount: number; total: number; issuedAt: string | null; missionId?: string | null }[];
  payments: { id: string; direction: string; invoiceId: string | null; invoiceNumber: string | null; quoteId?: string | null; quoteNumber?: string | null; ownerName: string | null; amount: number; baseAmount?: number | null; taxAmount?: number; withholdingAmount?: number; method: string; paidAt: string }[];
  expenses: { id: string; category: string; label: string; amountHt: number; taxAmount: number; amountTtc: number; spentAt: string; paymentMethod: string | null; status: string; missionId: string | null }[];
  payables: { id: string; kind: string; label: string; amount: number; dueDate: string; status: string; paidAt: string | null; method: string | null; expenseId: string | null; supplierName: string | null; ownerId?: string | null; withholdingAmount?: number }[];
  revenues: { id: string; missionId: string; missionRef: string; kind: string; label: string | null; amount: number; paymentMethod: string; receivedAt: string }[];
  payslips: { id: string; period: string; employeeName: string; advances: number; paidAt: string | null; status: string }[];
};

const line = (account: string, debit: number, credit = 0): Line => ({ account, debit, credit });
const credit = (account: string, amount: number): Line => ({ account, debit: 0, credit: amount });

/** Traduit chaque opération enregistrée en écriture équilibrée (partie double). */
export function buildEntries(src: Sources): Entry[] {
  const out: Entry[] = [];
  for (const o of src.openings) {
    out.push({ key: `an:${o.id}`, journal: "AN", date: o.entryDate, label: o.label, lines: [line(o.accountCode, o.debit, o.credit)] });
  }
  const collectedByMission = new Map<string, number>();
  for (const r of src.revenues) collectedByMission.set(r.missionId, (collectedByMission.get(r.missionId) ?? 0) + r.amount);
  for (const i of src.invoices) {
    if (!i.issuedAt || !["emise", "partielle", "payee"].includes(i.status)) continue;
    const lines = [line("411", i.total), credit("706", i.subtotal)];
    if (i.taxAmount) lines.push(credit("4431", i.taxAmount));
    // Les recettes de la prestation, déjà passées en 706 à l'encaissement, sont imputées sur la
    // facture sans réécrire les écritures passées (y compris celles d'un mois clôturé).
    const collected = i.missionId ? Math.min(collectedByMission.get(i.missionId) ?? 0, i.total) : 0;
    if (collected > 0) lines.push(line("706", collected), credit("411", collected));
    out.push({ key: `inv:${i.id}`, journal: "VE", date: i.issuedAt, label: `Facture ${i.number}`, lines, href: `/admin/factures/${i.id}` });
  }
  for (const p of src.payments) {
    const t = treasuryAccount(p.method);
    if (p.direction === "encaissement") {
      out.push({
        key: `pay:${p.id}`,
        journal: journalOf(t),
        date: p.paidAt,
        // Un acompte sur devis crédite le compte client : la facture qui suivra le soldera, sans réécrire l'écriture.
        label: p.invoiceNumber ? `Règlement facture ${p.invoiceNumber}` : p.quoteNumber ? `Acompte sur devis ${p.quoteNumber}` : "Encaissement client",
        lines: [line(t, p.amount), credit(p.invoiceId || p.quoteId ? "411" : "706", p.amount)],
        href: p.invoiceId ? `/admin/factures/${p.invoiceId}` : p.quoteId ? `/admin/devis/${p.quoteId}` : undefined,
      });
    } else {
      const tax = p.taxAmount ?? 0;
      const withheld = p.withholdingAmount ?? 0;
      const charge = p.amount - tax + withheld;
      out.push({
        key: `pay:${p.id}`,
        journal: journalOf(t),
        date: p.paidAt,
        label: `Reversement propriétaire${p.ownerName ? ` — ${p.ownerName}` : ""}`,
        lines: [line("622", charge), ...(tax ? [line("4452", tax)] : []), credit(t, p.amount), ...(withheld ? [credit("447", withheld)] : [])],
      });
    }
  }
  const payableByExpense = new Map(src.payables.filter((p) => p.expenseId).map((p) => [p.expenseId!, p]));
  for (const p of src.payables) {
    // Le forfait d'un propriétaire est comptabilisé par son versement (paiement décaissé).
    if (p.status === "annule" || p.ownerId) continue;
    const who = p.supplierName ? ` — ${p.supplierName}` : "";
    if (p.kind === "caution") {
      if (p.status === "paye" && p.paidAt) {
        const t = treasuryAccount(p.method);
        out.push({ key: `pyb:${p.id}`, journal: journalOf(t), date: p.paidAt, label: `Caution versée${who}`, lines: [line("275", p.amount), credit(t, p.amount)], href: "/admin/fournisseurs" });
      }
      continue;
    }
    const date = p.paidAt && p.paidAt < p.dueDate ? p.paidAt : p.dueDate;
    out.push({ key: `pyb:${p.id}`, journal: "AC", date, label: `${p.label}${who}`, lines: [line(p.kind === "loyer" ? "622" : "658", p.amount), credit("401", p.amount)], href: "/admin/fournisseurs" });
  }
  for (const e of src.expenses) {
    if (e.status !== "validee" && e.status !== "sans_justificatif") continue;
    const t = treasuryAccount(e.paymentMethod);
    const href = e.missionId ? `/admin/missions/${e.missionId}` : "/admin/finances";
    const unjustified = e.status === "sans_justificatif";
    const linked = payableByExpense.get(e.id);
    const lines = linked
      ? [
          line("401", e.amountHt),
          ...(e.taxAmount ? [line("4452", e.taxAmount)] : []),
          credit(t, e.amountTtc - (linked.withholdingAmount ?? 0)),
          ...(linked.withholdingAmount ? [credit("447", linked.withholdingAmount)] : []),
        ]
      : [line(EXPENSE_ACCOUNT[e.category] ?? "658", e.amountHt), ...(e.taxAmount ? [line("4452", e.taxAmount)] : []), credit(t, e.amountTtc)];
    out.push({ key: `exp:${e.id}`, journal: journalOf(t), date: e.spentAt, label: e.label, lines, href, unjustified });
  }
  for (const r of src.revenues) {
    const t = treasuryAccount(r.paymentMethod);
    out.push({ key: `rev:${r.id}`, journal: journalOf(t), date: r.receivedAt, label: `${r.label ?? "Recette de trajet"} — ${r.missionRef}`, lines: [line(t, r.amount), credit("706", r.amount)], href: `/admin/missions/${r.missionId}` });
  }
  for (const s of src.payslips) {
    if (s.status !== "paye" || !s.paidAt || s.advances <= 0) continue;
    out.push({ key: `psl:${s.id}`, journal: "OD", date: s.paidAt, label: `Avances retenues sur la paie ${s.period} — ${s.employeeName}`, lines: [line("661", s.advances), credit("421", s.advances)], href: "/admin/rh/paie" });
  }
  return numberEntries(out);
}

const JOURNAL_ORDER: JournalCode[] = ["AN", "VE", "AC", "CA", "BQ", "MM", "OD"];

export function sortEntries(entries: Entry[]) {
  return [...entries].sort((a, b) => a.date.localeCompare(b.date) || JOURNAL_ORDER.indexOf(a.journal) - JOURNAL_ORDER.indexOf(b.journal) || a.key.localeCompare(b.key));
}

/** Numérotation continue par journal et par mois : CA-2026-11-0001. */
export function numberEntries(entries: Entry[]): Entry[] {
  const seq = new Map<string, number>();
  return sortEntries(entries).map((e) => {
    const k = `${e.journal}-${e.date.slice(0, 7)}`;
    const n = (seq.get(k) ?? 0) + 1;
    seq.set(k, n);
    return { ...e, number: e.number ?? `${k}-${String(n).padStart(4, "0")}` };
  });
}

export const entryTotals = (e: Entry) => e.lines.reduce((s, l) => ({ debit: s.debit + l.debit, credit: s.credit + l.credit }), { debit: 0, credit: 0 });

export type BalanceRow = { account: string; label: string; debit: number; credit: number; solde: number };

export function trialBalance(entries: Entry[]): BalanceRow[] {
  const m = new Map<string, { debit: number; credit: number }>();
  for (const e of entries)
    for (const l of e.lines) {
      const r = m.get(l.account) ?? { debit: 0, credit: 0 };
      r.debit += l.debit;
      r.credit += l.credit;
      m.set(l.account, r);
    }
  return [...m.entries()].map(([account, r]) => ({ account, label: accountLabel(account), ...r, solde: r.debit - r.credit })).sort((a, b) => a.account.localeCompare(b.account));
}

export function ledger(entries: Entry[], account: string) {
  let balance = 0;
  const rows = [];
  for (const e of sortEntries(entries))
    for (const l of e.lines)
      if (l.account === account) {
        balance += l.debit - l.credit;
        rows.push({ date: e.date, number: e.number, label: e.label, href: e.href, debit: l.debit, credit: l.credit, balance, unjustified: e.unjustified });
      }
  return rows;
}

export function incomeStatement(entries: Entry[]) {
  const rows = trialBalance(entries);
  const products = rows.filter((r) => accountClass(r.account) === 7).map((r) => ({ ...r, amount: -r.solde }));
  const charges = rows.filter((r) => accountClass(r.account) === 6).map((r) => ({ ...r, amount: r.solde }));
  const totalProducts = products.reduce((s, r) => s + r.amount, 0);
  const totalCharges = charges.reduce((s, r) => s + r.amount, 0);
  const unjustified = entries.filter((e) => e.unjustified).reduce((s, e) => s + entryTotals(e).debit, 0);
  return { products, charges: charges.sort((a, b) => b.amount - a.amount), totalProducts, totalCharges, result: totalProducts - totalCharges, unjustified };
}

/**
 * Bilan à une date : cumul de toutes les écritures jusqu'à cette date.
 * Le résultat des exercices antérieurs (avant le 1er janvier) est isolé de celui de l'exercice en cours.
 */
export function balanceSheet(entries: Entry[], asOf: string) {
  const until = entries.filter((e) => e.date <= asOf);
  const yearStart = `${asOf.slice(0, 4)}-01-01`;
  const resultOf = (list: Entry[]) => incomeStatement(list).result;
  const previous = resultOf(until.filter((e) => e.date < yearStart));
  const current = resultOf(until.filter((e) => e.date >= yearStart));
  const rows = trialBalance(until).filter((r) => accountClass(r.account) <= 5 && r.solde !== 0);
  const pick = (f: (r: BalanceRow) => boolean, sign: 1 | -1) => rows.filter(f).map((r) => ({ account: r.account, label: r.label, amount: sign * r.solde }));
  const fixed = pick((r) => accountClass(r.account) === 2, 1);
  const receivables = pick((r) => accountClass(r.account) === 4 && r.solde > 0, 1);
  const cashAssets = pick((r) => isTreasury(r.account) && r.solde > 0, 1);
  const equity = [
    ...pick((r) => accountClass(r.account) === 1 && !r.account.startsWith("16"), -1),
    ...(previous ? [{ account: "12", label: "Résultats antérieurs non affectés", amount: previous }] : []),
    { account: "13", label: `Résultat de l'exercice ${asOf.slice(0, 4)} (en cours)`, amount: current },
  ];
  const debts = [...pick((r) => r.account.startsWith("16"), -1), ...pick((r) => accountClass(r.account) === 4 && r.solde < 0, -1)];
  const cashLiabilities = pick((r) => isTreasury(r.account) && r.solde < 0, -1);
  const sum = (l: { amount: number }[]) => l.reduce((s, r) => s + r.amount, 0);
  const totalAssets = sum(fixed) + sum(receivables) + sum(cashAssets);
  const totalLiabilities = sum(equity) + sum(debts) + sum(cashLiabilities);
  return {
    assets: { fixed, receivables, cash: cashAssets },
    liabilities: { equity, debts, cash: cashLiabilities },
    totalAssets,
    totalLiabilities,
    balanced: totalAssets === totalLiabilities,
    currentResult: current,
    cash: sum(cashAssets) - sum(cashLiabilities),
  };
}

/** Tableau des emplois et ressources de trésorerie : d'où vient l'argent, où il est parti. */
export function cashFlow(all: Entry[], from: string, to: string) {
  const treasuryOf = (list: Entry[]) => list.reduce((s, e) => s + e.lines.filter((l) => isTreasury(l.account)).reduce((x, l) => x + l.debit - l.credit, 0), 0);
  const opening = treasuryOf(all.filter((e) => e.date < from));
  const period = all.filter((e) => e.date >= from && e.date <= to);
  const flows = new Map<string, { account: string; label: string; section: "exploitation" | "investissement" | "financement"; inflow: number; outflow: number }>();
  for (const e of period) {
    const move = e.lines.filter((l) => isTreasury(l.account)).reduce((x, l) => x + l.debit - l.credit, 0);
    if (!move) continue;
    const counter = e.lines.filter((l) => !isTreasury(l.account));
    const weight = counter.reduce((s, l) => s + l.debit + l.credit, 0) || 1;
    for (const l of counter) {
      const share = Math.round((move * (l.debit + l.credit)) / weight);
      const c = accountClass(l.account);
      const section = c === 2 ? "investissement" : c === 1 || l.account === "275" ? (l.account === "275" ? "investissement" : "financement") : "exploitation";
      const r = flows.get(l.account) ?? { account: l.account, label: accountLabel(l.account), section, inflow: 0, outflow: 0 };
      if (share > 0) r.inflow += share;
      else r.outflow -= share;
      flows.set(l.account, r);
    }
  }
  const rows = [...flows.values()];
  const resources = rows.filter((r) => r.inflow > 0).sort((a, b) => b.inflow - a.inflow);
  const uses = rows.filter((r) => r.outflow > 0).sort((a, b) => b.outflow - a.outflow);
  const inflow = resources.reduce((s, r) => s + r.inflow, 0);
  const outflow = uses.reduce((s, r) => s + r.outflow, 0);
  const bySection = (["exploitation", "investissement", "financement"] as const).map((section) => ({
    section,
    net: rows.filter((r) => r.section === section).reduce((s, r) => s + r.inflow - r.outflow, 0),
  }));
  return { opening, inflow, outflow, closing: opening + treasuryOf(period), resources, uses, bySection };
}

export const isBalanced = (entries: Entry[]) => {
  const t = entries.reduce((s, e) => {
    const x = entryTotals(e);
    return { debit: s.debit + x.debit, credit: s.credit + x.credit };
  }, { debit: 0, credit: 0 });
  return { ...t, gap: t.debit - t.credit };
};
