import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { FileText } from "lucide-react";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { PayablesTable } from "@/components/app/payables-table";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { FileInput } from "@/components/file-input";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { addPayable, deleteSupplier, saveSupplier, uploadSupplierDocument } from "@/server/actions/admin-suppliers";
import { CONTRACT_STATUSES, PAYABLE_KINDS, SUPPLIER_CATEGORIES, expenseCategoryLabel, supplierCategoryLabel, vehicleOwnershipLabel } from "@/lib/domain";
import { fcfa, fdate, isoDayFromNow } from "@/lib/format";
import { FileLink } from "@/components/app/file-actions";

export default async function SupplierDetail({ params }: PageProps<"/admin/fournisseurs/[id]">) {
  await requirePermission("suppliers.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [s] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, id)).limit(1);
  if (!s) notFound();
  const today = isoDayFromNow(0);
  const [contracts, payables, expenses, docs, vehicles] = await Promise.all([
    db.select().from(schema.contracts).where(eq(schema.contracts.supplierId, id)).orderBy(desc(schema.contracts.createdAt)),
    db.select().from(schema.payables).where(eq(schema.payables.supplierId, id)).orderBy(asc(schema.payables.dueDate), asc(schema.payables.kind)),
    db.select().from(schema.expenses).where(eq(schema.expenses.supplierId, id)).orderBy(desc(schema.expenses.spentAt)).limit(50),
    db
      .select()
      .from(schema.documents)
      .where(and(eq(schema.documents.entityType, "supplier"), eq(schema.documents.entityId, id)))
      .orderBy(desc(schema.documents.createdAt)),
    db
      .select({ id: schema.vehicles.id, brand: schema.vehicles.brand, model: schema.vehicles.model, plate: schema.vehicles.plate, ownership: schema.vehicles.ownership })
      .from(schema.vehicles)
      .where(eq(schema.vehicles.supplierId, id)),
  ]);
  const penalty = contracts.find((c) => c.latePenaltyPerDay)?.latePenaltyPerDay ?? null;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/fournisseurs", label: "Fournisseurs" }}
        title={s.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {supplierCategoryLabel(s.category)} {!s.isActive && <Badge>Inactif</Badge>}
          </span>
        }
        actions={<ButtonLink href={`/admin/contrats/nouveau?fournisseur=${s.id}`}>Nouveau contrat</ButtonLink>}
      />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Card title="Échéancier">
            <PayablesTable rows={payables} penaltyPerDay={penalty} today={today} />
            <details className="mt-4 rounded-xl border border-border p-4">
              <summary className="cursor-pointer text-sm font-medium">Ajouter une échéance ponctuelle</summary>
              <ActionForm action={addPayable} className="mt-4 grid gap-4 sm:grid-cols-2" resetOnSuccess>
                <input type="hidden" name="supplierId" value={s.id} />
                <TextField name="label" label="Libellé" required className="sm:col-span-2" />
                <SelectField name="kind" label="Nature" options={PAYABLE_KINDS} defaultValue="autre" />
                <TextField name="amount" type="number" label="Montant (FCFA)" required />
                <TextField name="dueDate" type="date" label="Échéance" required defaultValue={today} />
                <SelectField name="contractId" label="Contrat lié" options={contracts.map((c) => ({ value: c.id, label: `${c.number} — ${c.title}` }))} placeholder="Aucun" />
                <div className="flex justify-end sm:col-span-2">
                  <SubmitButton>Ajouter</SubmitButton>
                </div>
              </ActionForm>
            </details>
          </Card>

          <Card title="Contrats">
            {contracts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun contrat enregistré.</p>
            ) : (
              <ul className="divide-y divide-border">
                {contracts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <Link href={`/admin/contrats/${c.id}`} className="hover:text-gold">
                      <span className="block font-medium">{c.title}</span>
                      <span className="text-xs text-muted-foreground">
                        <span className="whitespace-nowrap font-mono">{c.number}</span>
                        {c.startDate ? ` · ${fdate(c.startDate)}${c.endDate ? ` → ${fdate(c.endDate)}` : ""}` : ""}
                        {c.amount ? ` · ${fcfa(c.amount)} / mois` : ""}
                      </span>
                    </Link>
                    <StatusBadge list={CONTRACT_STATUSES} value={c.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Dépenses enregistrées">
            {expenses.length === 0 ? (
              <p className="text-sm text-muted-foreground">Les paiements d&apos;échéances et les dépenses rattachées à ce fournisseur apparaissent ici.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {expenses.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      <span className="block">{e.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {fdate(e.spentAt)} · {expenseCategoryLabel(e.category)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap font-medium">{fcfa(e.amountTtc)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Fiche fournisseur">
            <ActionForm action={saveSupplier} className="space-y-4">
              <input type="hidden" name="id" value={s.id} />
              <TextField name="name" label="Raison sociale" required defaultValue={s.name} />
              <SelectField name="category" label="Catégorie" options={SUPPLIER_CATEGORIES} defaultValue={s.category} />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField name="contactName" label="Interlocuteur" defaultValue={s.contactName} />
                <TextField name="phone" label="Téléphone" defaultValue={s.phone} />
                <TextField name="email" type="email" label="E-mail" defaultValue={s.email} />
                <TextField name="city" label="Ville" defaultValue={s.city} />
                <TextField name="ninea" label="NINEA" defaultValue={s.ninea} />
                <TextField name="rccm" label="RCCM" defaultValue={s.rccm} />
              </div>
              <TextField name="address" label="Adresse" defaultValue={s.address} />
              <TextAreaField name="paymentTerms" label="Coordonnées et conditions de paiement" rows={2} defaultValue={s.paymentTerms} />
              <TextAreaField name="notes" label="Notes internes" rows={3} defaultValue={s.notes} />
              <CheckboxField name="isActive" label="Fournisseur actif" defaultChecked={s.isActive} />
              <div className="flex justify-between">
                <ConfirmActionButton action={deleteSupplier} fields={{ id: s.id }} confirm={`Supprimer « ${s.name} » ?`} variant="ghost" className="text-destructive">
                  Supprimer
                </ConfirmActionButton>
                <SubmitButton>Enregistrer</SubmitButton>
              </div>
            </ActionForm>
          </Card>

          {vehicles.length > 0 && (
            <Card title="Véhicules fournis">
              <ul className="space-y-2 text-sm">
                {vehicles.map((v) => (
                  <li key={v.id}>
                    <Link href={`/admin/vehicules/${v.id}`} className="font-medium hover:text-gold">
                      {v.brand} {v.model} {v.plate ? `· ${v.plate}` : ""}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{vehicleOwnershipLabel(v.ownership)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Documents">
            {docs.length > 0 && (
              <ul className="mb-4 space-y-2 text-sm">
                {docs.map((d) => (
                  <li key={d.id}>
                    <FileLink src={`/api/files/${d.fileId}`} title={d.label ?? "Document"} className="flex items-center gap-2 hover:text-gold">
                      <FileText className="size-4 text-gold" /> {d.label ?? "Document"}
                      <span className="text-xs text-muted-foreground">· {fdate(d.createdAt)}</span>
                    </FileLink>
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={uploadSupplierDocument} className="space-y-3" resetOnSuccess>
              <input type="hidden" name="supplierId" value={s.id} />
              <TextField name="label" label="Libellé" required placeholder="Ex. Carte grise, attestation, RIB" />
              <FileInput name="file" label="Fichier" hint="PDF, JPG ou PNG, 3,5 Mo maximum." />
              <SubmitButton className="w-full">Ajouter le document</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
