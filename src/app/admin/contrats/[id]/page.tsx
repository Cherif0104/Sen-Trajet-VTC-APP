import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { FileText } from "lucide-react";
import { ContractForm } from "@/components/app/contract-form";
import { PayablesTable } from "@/components/app/payables-table";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { generateSchedule } from "@/server/actions/admin-suppliers";
import { fdate, isoDayFromNow } from "@/lib/format";
import { contractAlerts } from "@/lib/contracts";
import { ContractEventForm } from "@/components/app/contract-event-form";
import { employeeOptions } from "@/server/queries/hr";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { customerOptions, ownerOptions, supplierOptions, vehicleOptions } from "@/server/queries/admin";
import { payablesSituation } from "@/lib/schedule";
import { scheduleAlerts } from "@/lib/contracts";
import { CONTRACT_STATUSES, contractEventKindLabel } from "@/lib/domain";

export default async function ContractDetail({ params }: PageProps<"/admin/contrats/[id]">) {
  await requirePermission("contracts.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [c] = await db.select().from(schema.contracts).where(eq(schema.contracts.id, id)).limit(1);
  if (!c) notFound();
  const payables =
    c.type === "fournisseur" ? await db.select().from(schema.payables).where(eq(schema.payables.contractId, c.id)).orderBy(asc(schema.payables.dueDate), asc(schema.payables.kind)) : [];
  const [customers, owners, vehicles, suppliers, employees, events] = await Promise.all([
    customerOptions(),
    ownerOptions(),
    vehicleOptions(true),
    supplierOptions(),
    employeeOptions(),
    db
      .select({ ev: schema.contractEvents, by: schema.users.fullName })
      .from(schema.contractEvents)
      .leftJoin(schema.users, eq(schema.users.id, schema.contractEvents.createdBy))
      .where(eq(schema.contractEvents.contractId, c.id))
      .orderBy(desc(schema.contractEvents.eventDate), desc(schema.contractEvents.createdAt)),
  ]);
  const alerts = [...contractAlerts(c, isoDayFromNow(0)), ...scheduleAlerts(payablesSituation(payables, isoDayFromNow(0)))];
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
      {alerts.length > 0 && (
        <div className="mb-6 space-y-2">
          {alerts.map((a) => (
            <p key={a.text} className={`rounded-xl border p-3 text-sm ${a.tone === "danger" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
              {a.text}
            </p>
          ))}
        </div>
      )}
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
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <ContractForm contract={c} options={{ customers, owners, vehicles, suppliers, employees }} />
        </Card>
        <Card title="Suivi du contrat">
          {events.length === 0 ? (
            <p className="mb-4 text-sm text-muted-foreground">Consignez ici chaque étape : remise du véhicule, avenants, relances, renouvellement ou résiliation.</p>
          ) : (
            <ol className="mb-4 space-y-3 border-l border-border pl-4 text-sm">
              {events.map(({ ev, by }) => (
                <li key={ev.id} className="relative">
                  <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-gold" />
                  <span className="block font-medium">{ev.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {contractEventKindLabel(ev.kind)} · {fdate(ev.eventDate)} · {by ?? "—"}
                  </span>
                  {ev.description && <span className="mt-1 block whitespace-pre-line text-muted-foreground">{ev.description}</span>}
                  {ev.fileId && (
                    <a href={`/api/files/${ev.fileId}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-gold hover:underline">
                      <FileText className="size-3.5" /> Pièce jointe
                    </a>
                  )}
                </li>
              ))}
            </ol>
          )}
          <ContractEventForm contractId={c.id} />
        </Card>
      </div>
    </>
  );
}
