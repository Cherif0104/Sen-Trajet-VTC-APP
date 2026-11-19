import Link from "next/link";
import { desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { ExpenseEditForm, PaymentEditForm, RevenueEditForm } from "@/components/app/correction-forms";
import { EmptyState, FilterBar, PageHeader, StatusBadge } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { deleteRecord, duplicateRecord, invoiceBackToDraft, reopenMission } from "@/server/actions/corrections";
import { getDb, schema } from "@/server/db";
import { qOf } from "@/server/queries/admin";
import { CORRECTION_TYPES, isCorrectionType, type CorrectionType } from "@/lib/corrections";
import { EXPENSE_STATUSES, INVOICE_STATUSES, MISSION_STATUSES, PARCEL_STATUSES, expenseCategoryLabel, paymentMethodLabel, revenueKindLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";

export const metadata = { title: "Corrections" };

type Row = { key: string; title: React.ReactNode; subtitle: string; amount?: number; badge?: React.ReactNode; href?: string; edit?: React.ReactNode; actions: React.ReactNode };

const day = (d: Date | string | null) => (d ? (typeof d === "string" ? d : d.toISOString()).slice(0, 10) : "");
const like = (q: string) => `%${q}%`;

function Del({ type, id, what }: { type: CorrectionType; id: string; what: string }) {
  return (
    <ConfirmActionButton action={deleteRecord} fields={{ type, id }} confirm={`Supprimer définitivement ${what} ? Les écritures comptables liées disparaissent aussi. Le contenu reste consultable dans le journal d'audit.`} variant="destructive" size="sm">
      Supprimer
    </ConfirmActionButton>
  );
}
function Dup({ type, id }: { type: CorrectionType; id: string }) {
  return (
    <ConfirmActionButton action={duplicateRecord} fields={{ type, id }} confirm="Créer une copie à la date du jour ?" variant="outline" size="sm">
      Dupliquer
    </ConfirmActionButton>
  );
}

async function rowsFor(type: CorrectionType, q: string): Promise<Row[]> {
  const db = await getDb();
  const where = (...cols: Parameters<typeof ilike>[0][]): SQL | undefined => (q ? or(...cols.map((c) => ilike(c, like(q)))) : undefined);
  switch (type) {
    case "invoice": {
      const list = await db
        .select({ i: schema.invoices, name: schema.customers.fullName })
        .from(schema.invoices)
        .leftJoin(schema.customers, eq(schema.customers.id, schema.invoices.customerId))
        .where(where(schema.invoices.number, schema.customers.fullName))
        .orderBy(desc(schema.invoices.createdAt))
        .limit(100);
      return list.map(({ i, name }) => ({
        key: i.id,
        title: i.number,
        subtitle: [name, i.issuedAt ? `émise le ${fdate(day(i.issuedAt))}` : "brouillon"].filter(Boolean).join(" · "),
        amount: i.total,
        badge: <StatusBadge list={INVOICE_STATUSES} value={i.status} />,
        href: `/admin/factures/${i.id}`,
        actions: (
          <>
            <Dup type="invoice" id={i.id} />
            {i.status !== "brouillon" && (
              <ConfirmActionButton action={invoiceBackToDraft} fields={{ id: i.id }} confirm="Repasser cette facture en brouillon pour la modifier ? Ses paiements doivent avoir été supprimés." variant="outline" size="sm">
                Repasser en brouillon
              </ConfirmActionButton>
            )}
            <Del type="invoice" id={i.id} what={`la facture ${i.number} et ses paiements`} />
          </>
        ),
      }));
    }
    case "payment": {
      const list = await db
        .select({ p: schema.payments, number: schema.invoices.number, owner: schema.owners.fullName })
        .from(schema.payments)
        .leftJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId))
        .leftJoin(schema.owners, eq(schema.owners.id, schema.payments.ownerId))
        .where(where(schema.invoices.number, schema.owners.fullName, schema.payments.reference))
        .orderBy(desc(schema.payments.createdAt))
        .limit(100);
      return list.map(({ p, number, owner }) => ({
        key: p.id,
        title: p.direction === "encaissement" ? `Encaissement${number ? ` — ${number}` : ""}` : `Reversement — ${owner ?? "propriétaire"}`,
        subtitle: `${fdate(day(p.paidAt))} · ${paymentMethodLabel(p.method)}`,
        amount: p.amount,
        href: p.invoiceId ? `/admin/factures/${p.invoiceId}` : undefined,
        edit: <PaymentEditForm p={{ id: p.id, amount: p.amount, method: p.method, paidAt: day(p.paidAt) }} />,
        actions: <Del type="payment" id={p.id} what={`ce paiement de ${fcfa(p.amount)}`} />,
      }));
    }
    case "revenue": {
      const list = await db
        .select({ r: schema.missionRevenues, ref: schema.missions.reference })
        .from(schema.missionRevenues)
        .innerJoin(schema.missions, eq(schema.missions.id, schema.missionRevenues.missionId))
        .where(where(schema.missions.reference, schema.missionRevenues.label))
        .orderBy(desc(schema.missionRevenues.receivedAt))
        .limit(100);
      return list.map(({ r, ref }) => ({
        key: r.id,
        title: `${revenueKindLabel(r.kind)} — ${r.label ?? `${r.quantity} × ${fcfa(r.unitPrice)}`}`,
        subtitle: `${ref} · ${fdate(day(r.receivedAt))} · ${paymentMethodLabel(r.paymentMethod)}`,
        amount: r.amount,
        href: `/admin/missions/${r.missionId}`,
        edit: <RevenueEditForm r={{ id: r.id, label: r.label, quantity: r.quantity, unitPrice: r.unitPrice, paymentMethod: r.paymentMethod, date: day(r.receivedAt) }} />,
        actions: (
          <>
            <Dup type="revenue" id={r.id} />
            <Del type="revenue" id={r.id} what={`cette recette de ${fcfa(r.amount)}`} />
          </>
        ),
      }));
    }
    case "expense": {
      const list = await db.select().from(schema.expenses).where(where(schema.expenses.label, schema.expenses.supplier)).orderBy(desc(schema.expenses.createdAt)).limit(100);
      return list.map((e) => ({
        key: e.id,
        title: e.label,
        subtitle: `${fdate(day(e.spentAt))} · ${expenseCategoryLabel(e.category)}${e.paymentMethod ? ` · ${paymentMethodLabel(e.paymentMethod)}` : ""}`,
        amount: e.amountTtc,
        badge: <StatusBadge list={EXPENSE_STATUSES} value={e.status} />,
        href: e.missionId ? `/admin/missions/${e.missionId}` : undefined,
        edit: <ExpenseEditForm e={{ id: e.id, label: e.label, category: e.category, amountHt: e.amountHt, taxAmount: e.taxAmount, spentAt: day(e.spentAt), paymentMethod: e.paymentMethod, status: e.status }} />,
        actions: (
          <>
            <Dup type="expense" id={e.id} />
            <Del type="expense" id={e.id} what={`la dépense « ${e.label} »`} />
          </>
        ),
      }));
    }
    case "mission": {
      const list = await db.select().from(schema.missions).where(where(schema.missions.reference, schema.missions.pickup, schema.missions.destination)).orderBy(desc(schema.missions.createdAt)).limit(100);
      return list.map((m) => ({
        key: m.id,
        title: `${m.reference} · ${[m.pickup, m.destination].filter(Boolean).join(" → ")}`,
        subtitle: m.startAt ? `Départ le ${fdate(day(m.startAt))}` : "Sans date",
        badge: <StatusBadge list={MISSION_STATUSES} value={m.status} />,
        href: `/admin/missions/${m.id}`,
        actions: (
          <>
            {m.status === "terminee" && (
              <ConfirmActionButton action={reopenMission} fields={{ id: m.id }} confirm="Rouvrir cette mission ? Ses recettes, dépenses et informations redeviennent modifiables." variant="outline" size="sm">
                Rouvrir
              </ConfirmActionButton>
            )}
            <Dup type="mission" id={m.id} />
            <Del type="mission" id={m.id} what={`la mission ${m.reference} avec ses recettes, dépenses et colis`} />
          </>
        ),
      }));
    }
    case "parcel": {
      const list = await db.select().from(schema.parcels).where(where(schema.parcels.reference, schema.parcels.recipientPhone, schema.parcels.senderPhone, schema.parcels.recipientName)).orderBy(desc(schema.parcels.createdAt)).limit(100);
      return list.map((p) => ({
        key: p.id,
        title: `${p.reference} · ${p.destinationCity}`,
        subtitle: `${p.recipientName ?? ""} ${p.recipientPhone} · ${fdate(day(p.createdAt))}`,
        amount: p.price,
        badge: <StatusBadge list={PARCEL_STATUSES} value={p.status} />,
        href: `/admin/missions/${p.missionId}`,
        actions: <Del type="parcel" id={p.id} what={`le colis ${p.reference}, sa recette et sa commission`} />,
      }));
    }
    case "request": {
      const list = await db.select().from(schema.requests).where(where(schema.requests.reference, schema.requests.contactName, schema.requests.email)).orderBy(desc(schema.requests.createdAt)).limit(100);
      return list.map((r) => ({
        key: r.id,
        title: `${r.reference} · ${r.contactName}`,
        subtitle: [r.pickup, r.destination].filter(Boolean).join(" → ") || fdate(day(r.createdAt)),
        href: `/admin/demandes/${r.id}`,
        actions: <Del type="request" id={r.id} what={`la demande ${r.reference}`} />,
      }));
    }
    case "quote": {
      const list = await db.select().from(schema.quotes).where(where(schema.quotes.number)).orderBy(desc(schema.quotes.createdAt)).limit(100);
      return list.map((x) => ({
        key: x.id,
        title: x.number,
        subtitle: fdate(day(x.createdAt)),
        amount: x.total,
        href: `/admin/devis/${x.id}`,
        actions: <Del type="quote" id={x.id} what={`le devis ${x.number}`} />,
      }));
    }
  }
}

export default async function CorrectionsPage({ searchParams }: PageProps<"/admin/corrections">) {
  await requirePermission("data.correct");
  const sp = await searchParams;
  const type: CorrectionType = isCorrectionType(sp.type) ? sp.type : "revenue";
  const q = qOf(sp, "q");
  const rows = await rowsFor(type, q);

  return (
    <>
      <PageHeader
        title="Corrections"
        description="Réservé au super administrateur : modifier, dupliquer ou supprimer une saisie (données de test, erreurs). Chaque correction est tracée dans le journal d'audit avec le contenu d'origine. Un mois clôturé en comptabilité doit être rouvert avant toute correction."
      />
      <nav className="-mx-1 mb-4 flex gap-1 overflow-x-auto pb-1" aria-label="Type de données">
        {CORRECTION_TYPES.map((t) => (
          <Link
            key={t.value}
            href={`/admin/corrections?type=${t.value}`}
            aria-current={type === t.value ? "page" : undefined}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${type === t.value ? "border-ink bg-ink text-gold-light" : "border-border bg-white hover:border-gold"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <FilterBar action="/admin/corrections" q={q} placeholder="Référence, libellé, nom, téléphone…">
        <input type="hidden" name="type" value={type} />
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Rien à corriger ici" text={q ? "Aucun résultat pour cette recherche." : "Aucune saisie de ce type."} />
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.key} className="rounded-2xl border border-border bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{r.href ? <Link href={r.href} className="hover:text-gold">{r.title}</Link> : r.title}</p>
                  <p className="text-xs text-muted-foreground">{r.subtitle}</p>
                </div>
                <div className="flex items-center gap-2">
                  {r.badge}
                  {r.amount !== undefined && <span className="font-semibold whitespace-nowrap">{fcfa(r.amount)}</span>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">{r.actions}</div>
              {r.edit && (
                <details className="mt-3 rounded-xl bg-mist/60 p-3">
                  <summary className="cursor-pointer text-sm font-medium">Modifier</summary>
                  <div className="mt-3">{r.edit}</div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
