import { and, asc, gte, lte } from "drizzle-orm";
import { getCurrentUser } from "@/server/auth";
import { audit } from "@/server/core";
import { getDb, schema } from "@/server/db";
import { formatMoney, renderSummaryPdf } from "@/server/pdf";
import { CHANNELS, financeReport, journal, periodOf } from "@/server/queries/finance";
import { getSettings } from "@/server/settings";
import { EXPENSE_CATEGORIES, accountTypeLabel, expenseCategoryLabel, expenseStatusLabel, invoiceStatusLabel, paymentMethodLabel, requestStatusLabel, serviceLabel } from "@/lib/domain";
import { can } from "@/lib/permissions";
import { toCsv } from "@/lib/csv";
import { contentDisposition, reportFileName } from "@/lib/file-names";
import { accountLabel } from "@/lib/syscohada";
import { allEntries } from "@/server/accounting";

export async function GET(req: Request, ctx: RouteContext<"/api/export/[kind]">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "reports.view")) return new Response("Accès refusé", { status: 403 });
  const { kind } = await ctx.params;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const period = periodOf(sp);
  const download = new URL(req.url).searchParams.has("download");
  const csv = (body: string) =>
    new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": contentDisposition(reportFileName(kind, period.from, period.to, "csv"), true), "Cache-Control": "no-store" } });

  if (kind === "synthese") {
    const [r, settings] = await Promise.all([financeReport(period), getSettings()]);
    const t = r.totals;
    const bytes = await renderSummaryPdf({
      settings,
      ...period,
      sections: [
        { title: "Chiffre d'affaires facture", rows: [["Total HT", formatMoney(t.billedHt)], ["TVA collectee", formatMoney(t.billedTax)], ["Total TTC", formatMoney(t.billedTtc)], ["Nombre de factures", String(r.invoices.length)]] },
        { title: "Tresorerie", rows: [["Encaissements (dont recettes de trajet)", formatMoney(t.cashIn + t.tripIn)], ["Reversements proprietaires", formatMoney(t.payouts)], ["Depenses payees TTC (dont sans justificatif)", formatMoney(t.expTtc)], ["Solde", formatMoney(t.net)]] },
        { title: "TVA (indicatif)", rows: [["TVA collectee", formatMoney(t.billedTax)], ["TVA deductible", formatMoney(t.expTax)], ["Solde", formatMoney(t.vatBalance)]] },
        { title: "Depenses par categorie", rows: r.byCategory.length ? r.byCategory.map(([c, a]) => [expenseCategoryLabel(c), formatMoney(a)] as [string, string]) : [["Aucune depense", "-"]] },
      ],
    });
    await audit(user.id, "export.synthese", "report", null, period);
    return new Response(Buffer.from(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": contentDisposition(reportFileName(kind, period.from, period.to, "pdf"), download), "Cache-Control": "no-store" } });
  }

  if (kind === "factures" || kind === "paiements" || kind === "depenses") {
    const r = await financeReport(period);
    await audit(user.id, `export.${kind}`, "report", null, period);
    if (kind === "factures")
      return csv(
        toCsv(
          ["Numero", "Date emission", "Echeance", "Client", "Statut", "Total HT", "Taux TVA", "TVA", "Total TTC", "Deja paye", "Reste du"],
          r.invoices.map(({ i, name, company }) => [i.number, i.issuedAt, i.dueAt, company ?? name, invoiceStatusLabel(i.status), i.subtotal, i.taxRate, i.taxAmount, i.total, i.amountPaid, i.total - i.amountPaid]),
        ),
      );
    if (kind === "paiements")
      return csv(
        toCsv(
          ["Date", "Sens", "Montant", "Moyen", "Reference", "Facture", "Proprietaire", "Notes"],
          r.payments.map(({ p, invoice, owner }) => [p.paidAt, p.direction === "encaissement" ? "Encaissement" : "Reversement", p.amount, paymentMethodLabel(p.method), p.reference, invoice, owner, p.notes]),
        ),
      );
    return csv(
      toCsv(
        ["Date", "Categorie", "Libelle", "Fournisseur", "Vehicule", "Montant HT", "TVA", "Montant TTC", "Statut", "Moyen", "Reference", "Lien de transaction", "Pieces jointes"],
        r.expenses.map(({ e, brand, model, docs }) => [
          e.spentAt,
          expenseCategoryLabel(e.category),
          e.label,
          e.supplier,
          brand ? `${brand} ${model}` : "",
          e.amountHt,
          e.taxAmount,
          e.amountTtc,
          expenseStatusLabel(e.status),
          e.paymentMethod ? paymentMethodLabel(e.paymentMethod) : "",
          e.paymentReference,
          e.proofUrl,
          docs,
        ]),
      ),
    );
  }

  if (kind === "ecritures") {
    if (!can(user.role, "accounting.manage")) return new Response("Accès refusé", { status: 403 });
    const entries = (await allEntries()).filter((e) => e.date >= period.from && e.date <= period.to);
    await audit(user.id, "export.ecritures", "report", null, period);
    return csv(
      toCsv(
        ["Journal", "Numero", "Date", "Compte", "Intitule du compte", "Libelle", "Debit", "Credit", "Sans justificatif"],
        entries.flatMap((e) => e.lines.map((l) => [e.journal, e.number, e.date, l.account, accountLabel(l.account), e.label, l.debit, l.credit, e.unjustified ? "oui" : ""])),
      ),
    );
  }

  if (kind === "journal") {
    if (!can(user.role, "accounting.manage")) return new Response("Accès refusé", { status: 403 });
    const j = await journal(period);
    await audit(user.id, "export.journal", "report", null, period);
    let balance = 0;
    return csv(
      toCsv(
        ["Date", "Piece", "Libelle", "Categorie", "Canal", "Moyen", "Recette", "Depense", "Solde cumule", "Reference", "Lien de transaction", "Piece jointe"],
        j.entries.map((x) => {
          balance += x.inflow - x.outflow;
          return [
            x.date,
            x.piece,
            x.label,
            EXPENSE_CATEGORIES.some((c) => c.value === x.category) ? expenseCategoryLabel(x.category) : x.category,
            CHANNELS.find((c) => c.value === x.channel)?.label ?? x.channel,
            x.method ? paymentMethodLabel(x.method) : "",
            x.inflow || "",
            x.outflow || "",
            balance,
            x.proof.reference ?? "",
            x.proof.url ?? "",
            x.proof.fileId ? `${new URL(req.url).origin}/api/files/${x.proof.fileId}` : "",
          ];
        }),
      ),
    );
  }

  if (kind === "demandes") {
    if (!can(user.role, "requests.manage")) return new Response("Accès refusé", { status: 403 });
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.requests)
      .where(and(gte(schema.requests.createdAt, new Date(`${period.from}T00:00:00Z`)), lte(schema.requests.createdAt, new Date(`${period.to}T23:59:59Z`))))
      .orderBy(asc(schema.requests.createdAt));
    await audit(user.id, "export.demandes", "report", null, period);
    return csv(
      toCsv(
        ["Reference", "Recue le", "Type", "Prestation", "Statut", "Contact", "Type de compte", "Structure", "Telephone", "E-mail", "Date souhaitee", "Depart", "Destination", "Passagers"],
        rows.map((r) => [
          r.reference,
          r.createdAt.toISOString().slice(0, 16).replace("T", " "),
          r.kind === "reservation" ? "Reservation" : "Devis",
          serviceLabel(r.serviceType),
          requestStatusLabel(r.status),
          r.contactName,
          accountTypeLabel(r.accountType),
          r.companyName,
          r.phone,
          r.email,
          r.startDate,
          r.pickup,
          r.destination,
          r.passengers,
        ]),
      ),
    );
  }
  return new Response("Export inconnu", { status: 404 });
}
