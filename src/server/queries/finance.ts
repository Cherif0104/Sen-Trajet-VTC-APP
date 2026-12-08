import "server-only";
import { and, asc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { getDb, schema } from "../db";

export type Period = { from: string; to: string };

export function periodOf(sp: Record<string, string | string[] | undefined>): Period {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  const ok = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const from = ok(sp.from) ? (sp.from as string) : first;
  const to = ok(sp.to) ? (sp.to as string) : today;
  return from <= to ? { from, to } : { from: to, to: from };
}

export async function financeReport({ from, to }: Period) {
  const db = await getDb();
  const [invoices, payments, expenses, tripRevenues] = await Promise.all([
    db
      .select({ i: schema.invoices, name: schema.customers.fullName, company: schema.customers.companyName })
      .from(schema.invoices)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.invoices.customerId))
      .where(and(inArray(schema.invoices.status, ["emise", "partielle", "payee"]), gte(schema.invoices.issuedAt, from), lte(schema.invoices.issuedAt, to)))
      .orderBy(asc(schema.invoices.issuedAt)),
    db
      .select({ p: schema.payments, invoice: schema.invoices.number, owner: schema.owners.fullName })
      .from(schema.payments)
      .leftJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId))
      .leftJoin(schema.owners, eq(schema.owners.id, schema.payments.ownerId))
      .where(and(gte(schema.payments.paidAt, from), lte(schema.payments.paidAt, to)))
      .orderBy(asc(schema.payments.paidAt)),
    db
      .select({
        e: schema.expenses,
        brand: schema.vehicles.brand,
        model: schema.vehicles.model,
        docs: sql<number>`(select count(*) from documents d where d.entity_type = 'expense' and d.entity_id = ${schema.expenses.id})::int`,
      })
      .from(schema.expenses)
      .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.expenses.vehicleId))
      .where(and(gte(schema.expenses.spentAt, from), lte(schema.expenses.spentAt, to)))
      .orderBy(asc(schema.expenses.spentAt)),
    db
      .select({ r: schema.missionRevenues, mission: schema.missions.reference, pickup: schema.missions.pickup, destination: schema.missions.destination })
      .from(schema.missionRevenues)
      .innerJoin(schema.missions, eq(schema.missions.id, schema.missionRevenues.missionId))
      .where(and(sql`${schema.missionRevenues.receivedAt} >= ${from}::date`, sql`${schema.missionRevenues.receivedAt} < (${to}::date + 1)`))
      .orderBy(asc(schema.missionRevenues.receivedAt)),
  ]);
  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
  const billedHt = sum(invoices, (r) => r.i.subtotal);
  const billedTax = sum(invoices, (r) => r.i.taxAmount);
  const billedTtc = sum(invoices, (r) => r.i.total);
  const cashIn = sum(payments.filter((r) => r.p.direction === "encaissement"), (r) => r.p.amount);
  const tripIn = sum(tripRevenues, (r) => r.r.amount);
  const payouts = sum(payments.filter((r) => r.p.direction === "decaissement"), (r) => r.p.amount);
  // Argent sorti : dépenses validées + dépenses sans justificatif (comme en comptabilité et dans la
  // rentabilité). Seule une pièce justifie une TVA déductible.
  const spent = expenses.filter((r) => r.e.status === "validee" || r.e.status === "sans_justificatif");
  const validated = expenses.filter((r) => r.e.status === "validee");
  const expTtc = sum(spent, (r) => r.e.amountTtc);
  const expTax = sum(validated, (r) => r.e.taxAmount);
  const expHt = expTtc - expTax;
  const unprovenTtc = sum(expenses.filter((r) => r.e.status === "sans_justificatif"), (r) => r.e.amountTtc);
  const pendingTtc = sum(expenses.filter((r) => r.e.status === "a_valider"), (r) => r.e.amountTtc);
  const unprovenCount = expenses.filter((r) => r.e.status === "sans_justificatif").length;
  const byCategory = new Map<string, number>();
  for (const r of spent) byCategory.set(r.e.category, (byCategory.get(r.e.category) ?? 0) + r.e.amountTtc);
  return {
    invoices,
    payments,
    expenses,
    tripRevenues,
    totals: { billedHt, billedTax, billedTtc, cashIn, tripIn, payouts, expHt, expTax, expTtc, pendingTtc, unprovenCount, unprovenTtc, net: cashIn + tripIn - payouts - expTtc, vatBalance: billedTax - expTax },
    byCategory: [...byCategory.entries()].sort((a, b) => b[1] - a[1]),
  };
}

export async function unpaidInvoices() {
  const db = await getDb();
  return db
    .select({ i: schema.invoices, name: schema.customers.fullName, company: schema.customers.companyName })
    .from(schema.invoices)
    .leftJoin(schema.customers, eq(schema.customers.id, schema.invoices.customerId))
    .where(and(inArray(schema.invoices.status, ["emise", "partielle"]), ne(schema.invoices.total, schema.invoices.amountPaid)))
    .orderBy(asc(schema.invoices.dueAt));
}

export const CHANNELS = [
  { value: "especes", label: "Caisse (espèces)" },
  { value: "wave", label: "Wave" },
  { value: "orange_money", label: "Orange Money" },
  { value: "banque", label: "Banque (virement, chèque, carte)" },
  { value: "inconnu", label: "Moyen non renseigné" },
] as const;

export function channelOf(method: string | null | undefined) {
  if (!method) return "inconnu";
  if (method === "virement" || method === "cheque" || method === "carte") return "banque";
  return method;
}

export type JournalEntry = {
  id: string;
  date: string;
  piece: string;
  label: string;
  category: string;
  channel: string;
  method: string | null;
  inflow: number;
  outflow: number;
  proof: { fileId?: string; url?: string | null; reference?: string | null };
  href?: string;
};

/** Journal de trésorerie : encaissements, reversements et dépenses validées, avec leurs preuves. */
export async function journal({ from, to }: Period) {
  const r = await financeReport({ from, to });
  const db = await getDb();
  const expenseIds = r.expenses.map((x) => x.e.id);
  const paymentIds = r.payments.map((x) => x.p.id);
  const ids = [...expenseIds, ...paymentIds];
  const docs = ids.length
    ? await db
        .select({ entityId: schema.documents.entityId, fileId: schema.documents.fileId })
        .from(schema.documents)
        .where(and(inArray(schema.documents.entityType, ["expense", "payment"]), inArray(schema.documents.entityId, ids)))
    : [];
  const fileOf = new Map(docs.map((d) => [d.entityId, d.fileId]));
  const entries: JournalEntry[] = [];
  for (const { p, invoice, owner } of r.payments) {
    const isIn = p.direction === "encaissement";
    entries.push({
      id: p.id,
      date: p.paidAt,
      piece: isIn ? (invoice ?? "Encaissement") : "Reversement",
      label: isIn ? `Règlement client${invoice ? ` ${invoice}` : ""}` : `Reversement propriétaire · ${owner ?? ""}`,
      category: isIn ? "Encaissement client" : "Reversement propriétaire",
      channel: channelOf(p.method),
      method: p.method,
      inflow: isIn ? p.amount : 0,
      outflow: isIn ? 0 : p.amount,
      proof: { fileId: fileOf.get(p.id), reference: p.reference },
      href: p.invoiceId ? `/admin/factures/${p.invoiceId}` : undefined,
    });
  }
  for (const { r: t, mission, pickup, destination } of r.tripRevenues) {
    entries.push({
      id: t.id,
      date: t.receivedAt.toISOString().slice(0, 10),
      piece: mission,
      label: `${t.kind === "places" ? "Places" : t.kind === "bagages" ? "Bagages" : t.kind === "colis" ? "Colis" : "Recette"} · ${[pickup, destination].filter(Boolean).join(" → ")}${t.quantity > 1 ? ` (${t.quantity})` : ""}`,
      category: "Recette d'exploitation",
      channel: channelOf(t.paymentMethod),
      method: t.paymentMethod,
      inflow: t.amount,
      outflow: 0,
      proof: { reference: t.paymentReference ?? (t.collectedBy ? `Encaissé par ${t.collectedBy}` : null) },
      href: `/admin/missions/${t.missionId}`,
    });
  }
  for (const { e } of r.expenses) {
    if (e.status !== "validee") continue;
    entries.push({
      id: e.id,
      date: e.spentAt,
      piece: e.paymentReference ?? `DEP-${e.id.slice(0, 8).toUpperCase()}`,
      label: e.label,
      category: e.category,
      channel: channelOf(e.paymentMethod),
      method: e.paymentMethod,
      inflow: 0,
      outflow: e.amountTtc,
      proof: { fileId: fileOf.get(e.id), url: e.proofUrl, reference: e.paymentReference },
      href: e.missionId ? `/admin/missions/${e.missionId}` : undefined,
    });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date));
  const pending = r.expenses.filter((x) => x.e.status !== "validee");
  return { entries, pending, totals: r.totals };
}
