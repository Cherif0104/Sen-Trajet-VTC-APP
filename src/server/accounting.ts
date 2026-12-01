import "server-only";
import { eq, lte } from "drizzle-orm";
import { getDb, schema, type DB } from "./db";
import { UserError } from "./admin/util";
import { balanceSheet, buildEntries, cashFlow, incomeStatement, isBalanced, sortEntries, trialBalance, type Entry, type Sources } from "@/lib/accounting";
import { accountLabel } from "@/lib/syscohada";
import { fcfa } from "@/lib/format";
import { payablesSituation } from "@/lib/schedule";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;

const day = (d: Date) => d.toISOString().slice(0, 10);

async function loadSources(conn: Conn): Promise<Sources> {
  const [openings, invoices, payments, expenses, payables, revenues, payslips] = await Promise.all([
    conn.select().from(schema.accountingOpenings),
    conn.select().from(schema.invoices),
    conn
      .select({ p: schema.payments, invoiceNumber: schema.invoices.number, quoteNumber: schema.quotes.number, ownerName: schema.owners.fullName })
      .from(schema.payments)
      .leftJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId))
      .leftJoin(schema.quotes, eq(schema.quotes.id, schema.payments.quoteId))
      .leftJoin(schema.owners, eq(schema.owners.id, schema.payments.ownerId)),
    conn.select().from(schema.expenses),
    conn.select({ p: schema.payables, supplierName: schema.suppliers.name }).from(schema.payables).leftJoin(schema.suppliers, eq(schema.suppliers.id, schema.payables.supplierId)),
    conn.select({ r: schema.missionRevenues, missionRef: schema.missions.reference }).from(schema.missionRevenues).innerJoin(schema.missions, eq(schema.missions.id, schema.missionRevenues.missionId)),
    conn.select({ s: schema.payslips, employeeName: schema.employees.fullName }).from(schema.payslips).innerJoin(schema.employees, eq(schema.employees.id, schema.payslips.employeeId)),
  ]);
  return {
    openings,
    invoices,
    payments: payments.map(({ p, invoiceNumber, quoteNumber, ownerName }) => ({ ...p, invoiceNumber, quoteNumber, ownerName })),
    expenses,
    payables: payables.map(({ p, supplierName }) => ({ ...p, supplierName })),
    revenues: revenues.map(({ r, missionRef }) => ({ ...r, missionRef, receivedAt: day(r.receivedAt) })),
    payslips: payslips.map(({ s, employeeName }) => ({ ...s, employeeName })),
  };
}

/** Toutes les écritures : générées en direct, sauf pour les mois clôturés où l'instantané fait foi. */
export async function allEntries(conn?: Conn): Promise<Entry[]> {
  const db = conn ?? (await getDb());
  const [src, closures] = await Promise.all([loadSources(db), db.select().from(schema.accountingClosures)]);
  const closed = new Set(closures.map((c) => c.period));
  const live = buildEntries(src).filter((e) => !closed.has(e.date.slice(0, 7)));
  const frozen = closures.flatMap((c) => (c.snapshot as { entries: Entry[] }).entries);
  return sortEntries([...live, ...frozen]);
}

export async function liveEntriesOfMonth(conn: Conn, period: string) {
  return buildEntries(await loadSources(conn)).filter((e) => e.date.slice(0, 7) === period);
}

export async function assertPeriodOpen(conn: Conn, date: string) {
  const period = date.slice(0, 7);
  const [c] = await conn.select({ id: schema.accountingClosures.id }).from(schema.accountingClosures).where(eq(schema.accountingClosures.period, period));
  if (c) throw new UserError(`Le mois ${period} est clôturé en comptabilité : aucune opération ne peut plus y être datée.`);
}

export type Insight = { tone: "good" | "info" | "warning" | "danger"; title: string; text: string };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const monthsBetween = (from: string, to: string) => Math.max(1, (Date.parse(to) - Date.parse(from)) / 86_400_000 / 30.44);

/** États de la période et lecture commentée, calculés à partir des écritures. */
export async function accountingOverview(from: string, to: string) {
  const db = await getDb();
  const all = await allEntries(db);
  const inPeriod = all.filter((e) => e.date >= from && e.date <= to);
  const span = Date.parse(to) - Date.parse(from);
  const prevTo = day(new Date(Date.parse(from) - 86_400_000));
  const prevFrom = day(new Date(Date.parse(prevTo) - span));
  const income = incomeStatement(inPeriod);
  const previous = incomeStatement(all.filter((e) => e.date >= prevFrom && e.date <= prevTo));
  const sheet = balanceSheet(all, to);
  const flow = cashFlow(all, from, to);
  const check = isBalanced(all.filter((e) => e.date <= to));
  const today = day(new Date());
  const in30 = day(new Date(Date.now() + 30 * 86_400_000));
  const [pending, upcoming, closures] = await Promise.all([
    db.select({ amount: schema.expenses.amountTtc }).from(schema.expenses).where(eq(schema.expenses.status, "a_valider")),
    db
      .select({ amount: schema.payables.amount, kind: schema.payables.kind, label: schema.payables.label, dueDate: schema.payables.dueDate, status: schema.payables.status, notes: schema.payables.notes })
      .from(schema.payables)
      .where(lte(schema.payables.dueDate, in30)),
    db.select({ period: schema.accountingClosures.period }).from(schema.accountingClosures),
  ]);

  const insights: Insight[] = [];
  const ca = income.totalProducts;
  if (!ca && !income.totalCharges) {
    insights.push({ tone: "info", title: "Aucune opération sur la période", text: "Aucune recette ni dépense comptabilisée entre ces deux dates. Élargissez la période ou saisissez les opérations." });
  } else {
    insights.push({
      tone: income.result >= 0 ? "good" : "danger",
      title: income.result >= 0 ? `Bénéfice de ${fcfa(income.result)}` : `Perte de ${fcfa(-income.result)}`,
      text: ca
        ? `Chiffre d'affaires de ${fcfa(ca)} pour ${fcfa(income.totalCharges)} de charges : la marge nette est de ${pct(income.result, ca)} %.`
        : `Aucun produit enregistré sur la période pour ${fcfa(income.totalCharges)} de charges.`,
    });
  }
  if (previous.totalProducts && ca) {
    const evo = pct(ca - previous.totalProducts, previous.totalProducts);
    insights.push({
      tone: evo >= 0 ? "good" : "warning",
      title: `Chiffre d'affaires ${evo >= 0 ? "en hausse" : "en baisse"} de ${Math.abs(evo)} %`,
      text: `Comparé à la période précédente de même durée (${prevFrom} au ${prevTo}) : ${fcfa(previous.totalProducts)}. Les charges passent de ${fcfa(previous.totalCharges)} à ${fcfa(income.totalCharges)}.`,
    });
  }
  if (income.charges.length) {
    const top = income.charges.slice(0, 3).map((c) => `${c.label} ${pct(c.amount, income.totalCharges)} %`);
    insights.push({ tone: "info", title: "Principaux postes de charges", text: `${top.join(", ")} du total des charges.` });
    const fuel = income.charges.find((c) => c.account === "6053");
    if (fuel && ca) insights.push({ tone: pct(fuel.amount, ca) > 35 ? "warning" : "info", title: `Carburant : ${pct(fuel.amount, ca)} % du chiffre d'affaires`, text: `${fcfa(fuel.amount)} de carburant sur la période. Comparez les trajets identiques dans le rapport de rentabilité pour repérer les écarts.` });
  }
  const monthlyOut = flow.outflow / monthsBetween(from, to);
  if (sheet.cash < 0) {
    insights.push({ tone: "danger", title: "Trésorerie négative", text: `Les comptes de trésorerie affichent ${fcfa(sheet.cash)} au ${to}. Vérifiez les soldes d'ouverture et les encaissements non saisis.` });
  } else {
    insights.push({
      tone: monthlyOut && sheet.cash < monthlyOut ? "warning" : "good",
      title: `Trésorerie disponible : ${fcfa(sheet.cash)}`,
      text: monthlyOut
        ? `Au rythme des sorties de la période (${fcfa(Math.round(monthlyOut))} par mois), elle couvre environ ${Math.round((sheet.cash / monthlyOut) * 10) / 10} mois.`
        : "Aucune sortie de trésorerie sur la période.",
    });
  }
  const st = payablesSituation(upcoming, today);
  const toCover = st.overdue + st.soon;
  if (toCover) {
    insights.push({
      tone: st.overdue || toCover > sheet.cash ? "danger" : "info",
      title: `${fcfa(toCover)} d'échéances fournisseurs à régler`,
      text: `${st.overdue ? `${fcfa(st.overdue)} en retard (${st.overdueCount} ligne${st.overdueCount > 1 ? "s" : ""}) et ` : ""}${fcfa(st.soon)} sous 30 jours, d'après les échéanciers des contrats. ${toCover > sheet.cash ? "La trésorerie actuelle ne suffit pas à les couvrir." : "La trésorerie actuelle les couvre."}`,
    });
  }
  if (st.cancelledCount) insights.push({ tone: "warning", title: `${st.cancelledCount} échéance${st.cancelledCount > 1 ? "s" : ""} de contrat annulée${st.cancelledCount > 1 ? "s" : ""}`, text: `${fcfa(st.cancelled)} sortis des comptes. Si ces montants ont été versés (loyer, caution), rétablissez-les depuis la fiche du contrat et marquez-les réglés pour que le bilan soit juste.` });
  const bal = trialBalance(all.filter((e) => e.date <= to));
  const soldeOf = (code: string) => bal.find((r) => r.account === code)?.solde ?? 0;
  if (soldeOf("411") > 0) insights.push({ tone: "warning", title: `${fcfa(soldeOf("411"))} à encaisser auprès des clients`, text: "Factures émises non encore réglées (compte 411). Relancez depuis la page Factures." });
  if (soldeOf("401") < 0) insights.push({ tone: "info", title: `${fcfa(-soldeOf("401"))} dus aux fournisseurs`, text: "Échéances arrivées à terme et non payées (compte 401)." });
  const periodBal = trialBalance(inPeriod);
  const vatOut = -(periodBal.find((r) => r.account === "4431")?.solde ?? 0);
  const vatIn = periodBal.find((r) => r.account === "4452")?.solde ?? 0;
  if (vatOut || vatIn)
    insights.push({ tone: "info", title: `TVA nette estimée : ${fcfa(vatOut - vatIn)}`, text: `TVA facturée ${fcfa(vatOut)} moins TVA récupérable ${fcfa(vatIn)} sur la période. Montant indicatif, à confirmer lors de la déclaration.` });
  if (income.unjustified)
    insights.push({
      tone: "warning",
      title: `${fcfa(income.unjustified)} de dépenses sans justificatif`,
      text: "Elles sont bien comptées dans la trésorerie et les charges, mais sans pièce elles risquent de ne pas être admises en déduction fiscale. Joignez un reçu dès que possible.",
    });
  if (pending.length)
    insights.push({ tone: "info", title: `${pending.length} dépense(s) en attente de validation`, text: `${fcfa(pending.reduce((s, p) => s + p.amount, 0))} ne sont pas encore comptabilisés : ils le seront dès leur validation.` });
  if (income.charges.some((c) => c.account === "661"))
    insights.push({ tone: "info", title: "Paie : seul le net versé est comptabilisé", text: "Les cotisations sociales et la retenue d'impôt ne sont pas encore calculées par le logiciel. Saisissez-les en dépense lors de leur paiement." });
  if (check.gap) insights.push({ tone: "danger", title: "Écritures déséquilibrées", text: `Écart de ${fcfa(check.gap)} entre débit et crédit, dû aux soldes d'ouverture. Corrigez-les dans l'onglet Clôture.` });

  const closed = new Set(closures.map((c) => c.period));
  const currentMonth = today.slice(0, 7);
  const months = [...new Set(all.map((e) => e.date.slice(0, 7)))].filter((m) => m < currentMonth && !closed.has(m)).sort();
  if (months.length) insights.push({ tone: "info", title: `${months.length} mois terminé(s) non clôturé(s)`, text: `${months.join(", ")}. La clôture fige les écritures et verrouille les opérations de ces mois.` });

  return { all, inPeriod, income, previous, sheet, flow, check, insights, prev: { from: prevFrom, to: prevTo } };
}

export const accountName = (code: string) => `${code} — ${accountLabel(code)}`;
