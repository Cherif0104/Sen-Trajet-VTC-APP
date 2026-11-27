import { and, asc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { Badge, Card, DataTable, EmptyState, FilterBar, FilterSelect, PageHeader, StatCard } from "@/components/app/ui";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { qOf } from "@/server/queries/admin";
import { saveSupplier } from "@/server/actions/admin-suppliers";
import { SUPPLIER_CATEGORIES, supplierCategoryLabel } from "@/lib/domain";
import { fcfa, isoDayFromNow } from "@/lib/format";

export const metadata = { title: "Fournisseurs" };

export default async function SuppliersPage({ searchParams }: PageProps<"/admin/fournisseurs">) {
  await requirePermission("suppliers.manage");
  const sp = await searchParams;
  const q = qOf(sp);
  const category = qOf(sp, "categorie");
  const today = isoDayFromNow(0);
  const in30 = isoDayFromNow(30);
  const db = await getDb();
  const conds: SQL[] = [];
  if (category) conds.push(eq(schema.suppliers.category, category));
  if (q) conds.push(or(ilike(schema.suppliers.name, `%${q}%`), ilike(schema.suppliers.contactName, `%${q}%`), ilike(schema.suppliers.phone, `%${q}%`))!);
  const p = schema.payables;
  const [rows, [totals]] = await Promise.all([
    db
      .select({
        s: schema.suppliers,
        open: sql<number>`coalesce((select sum(amount) from payables x where x.supplier_id = ${schema.suppliers.id} and x.status = 'a_payer'), 0)::int`,
        overdue: sql<number>`coalesce((select sum(amount) from payables x where x.supplier_id = ${schema.suppliers.id} and x.status = 'a_payer' and x.due_date < ${today}), 0)::int`,
        spent: sql<number>`coalesce((select sum(amount_ttc) from expenses e where e.supplier_id = ${schema.suppliers.id}), 0)::int`,
      })
      .from(schema.suppliers)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(asc(schema.suppliers.name))
      .limit(500),
    db
      .select({
        overdue: sql<number>`coalesce(sum(${p.amount}) filter (where ${p.dueDate} < ${today}), 0)::int`,
        overdueCount: sql<number>`count(*) filter (where ${p.dueDate} < ${today})::int`,
        next30: sql<number>`coalesce(sum(${p.amount}) filter (where ${p.dueDate} >= ${today} and ${p.dueDate} <= ${in30}), 0)::int`,
      })
      .from(p)
      .where(eq(p.status, "a_payer")),
  ]);
  return (
    <>
      <PageHeader title="Fournisseurs" description="Loueurs de véhicules, garages, carburant, assurances, prestataires : contrats, échéances et dépenses." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 md:grid-cols-3 max-md:[&>*:last-child:nth-child(odd)]:col-span-2">
        <StatCard label="Fournisseurs actifs" value={rows.filter((r) => r.s.isActive).length} />
        <StatCard label="Échéances en retard" value={fcfa(totals.overdue)} hint={`${totals.overdueCount} échéance(s)`} />
        <StatCard label="À payer sous 30 jours" value={fcfa(totals.next30)} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <FilterBar action="/admin/fournisseurs" q={q} placeholder="Nom, contact, téléphone…">
            <FilterSelect name="categorie" value={category} options={SUPPLIER_CATEGORIES} placeholder="Toutes les catégories" />
          </FilterBar>
          <DataTable
            columns={[
              { key: "n", label: "Fournisseur" },
              { key: "c", label: "Contact" },
              { key: "o", label: "À payer", className: "text-right" },
              { key: "d", label: "Dépenses", className: "text-right" },
            ]}
            rows={rows.map(({ s, open, overdue, spent }) => ({
              key: s.id,
              href: `/admin/fournisseurs/${s.id}`,
              cells: {
                n: (
                  <span>
                    <span className="block font-medium">
                      {s.name} {!s.isActive && <Badge>Inactif</Badge>}
                    </span>
                    <span className="text-xs text-muted-foreground">{supplierCategoryLabel(s.category)}</span>
                  </span>
                ),
                c: (
                  <span className="text-sm">
                    {s.contactName && <span className="block">{s.contactName}</span>}
                    <span className="text-xs text-muted-foreground">{s.phone ?? "—"}</span>
                  </span>
                ),
                o: (
                  <span className="whitespace-nowrap">
                    {fcfa(open)}
                    {overdue > 0 && <span className="block text-xs font-medium text-destructive">dont {fcfa(overdue)} en retard</span>}
                  </span>
                ),
                d: <span className="whitespace-nowrap">{fcfa(spent)}</span>,
              },
            }))}
            empty={<EmptyState title="Aucun fournisseur" text="Ajoutez votre premier fournisseur avec le formulaire." />}
          />
        </div>
        <Card title="Ajouter un fournisseur" className="h-fit">
          <ActionForm action={saveSupplier} className="space-y-4" resetOnSuccess>
            <TextField name="name" label="Raison sociale" required />
            <SelectField name="category" label="Catégorie" options={SUPPLIER_CATEGORIES} defaultValue="autre" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField name="contactName" label="Interlocuteur" />
              <TextField name="phone" label="Téléphone" />
              <TextField name="email" type="email" label="E-mail" />
              <TextField name="city" label="Ville" />
            </div>
            <SubmitButton className="w-full">Ajouter</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
