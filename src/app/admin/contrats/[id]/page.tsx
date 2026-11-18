import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { FileText } from "lucide-react";
import { ContractForm } from "@/components/app/contract-form";
import { PayablesTable } from "@/components/app/payables-table";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { generateSchedule } from "@/server/actions/admin-suppliers";
import { isoDayFromNow } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { customerOptions, ownerOptions, supplierOptions, vehicleOptions } from "@/server/queries/admin";
import { CONTRACT_STATUSES } from "@/lib/domain";

export default async function ContractDetail({ params }: PageProps<"/admin/contrats/[id]">) {
  await requirePermission("contracts.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [c] = await db.select().from(schema.contracts).where(eq(schema.contracts.id, id)).limit(1);
  if (!c) notFound();
  const payables =
    c.type === "fournisseur" ? await db.select().from(schema.payables).where(eq(schema.payables.contractId, c.id)).orderBy(asc(schema.payables.dueDate), asc(schema.payables.kind)) : [];
  const [customers, owners, vehicles, suppliers] = await Promise.all([customerOptions(), ownerOptions(), vehicleOptions(true), supplierOptions()]);
  return (
    <>
      <PageHeader
        back={{ href: "/admin/contrats", label: "Contrats" }}
        title={c.title}
        description={
          <span className="flex items-center gap-2">
            <span className="whitespace-nowrap font-mono text-xs">{c.number}</span> <StatusBadge list={CONTRACT_STATUSES} value={c.status} />
            {c.sharedWithParty && <span>· Partagé avec le propriétaire</span>}
          </span>
        }
        actions={
          c.fileId && (
            <ButtonLink href={`/api/files/${c.fileId}`} target="_blank" variant="outline">
              <FileText className="size-4" /> Ouvrir le document
            </ButtonLink>
          )
        }
      />
      {c.type === "fournisseur" && (
        <Card title="Échéancier du contrat" className="mb-6">
          {payables.length > 0 ? (
            <PayablesTable rows={payables} penaltyPerDay={c.latePenaltyPerDay} today={isoDayFromNow(0)} />
          ) : (
            <ActionForm action={generateSchedule} className="flex flex-wrap items-end gap-4">
              <input type="hidden" name="contractId" value={c.id} />
              <p className="w-full text-sm text-muted-foreground">
                Génère un loyer par mois entre le début et la fin du contrat, au jour d&apos;échéance indiqué, et répartit la caution sur les premières échéances.
              </p>
              <TextField name="depositInstallments" type="number" label="Nombre de versements de la caution" defaultValue={1} className="w-56" />
              <SubmitButton>Générer l&apos;échéancier</SubmitButton>
            </ActionForm>
          )}
        </Card>
      )}
      <Card>
        <ContractForm contract={c} options={{ customers, owners, vehicles, suppliers }} />
      </Card>
    </>
  );
}
