import Link from "next/link";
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
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { ownerOptions, supplierOptions, vehicleOptions } from "@/server/queries/admin";
import { payablesSituation } from "@/lib/schedule";
import { scheduleAlerts } from "@/lib/contracts";
import { CONTRACT_STATUSES, contractEventKindLabel } from "@/lib/domain";
import { FileLink } from "@/components/app/file-actions";
import { FileActions } from "@/components/app/file-actions";

export default async function ContractDetail({ params }: PageProps<"/admin/contrats/[id]">) {
  await requirePermission("contracts.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [c] = await db.select().from(schema.contracts).where(eq(schema.contracts.id, id)).limit(1);
  if (!c) notFound();
  const payables =
    c.type === "fournisseur" || c.type === "proprietaire" ? await db.select().from(schema.payables).where(eq(schema.payables.contractId, c.id)).orderBy(asc(schema.payables.dueDate), asc(schema.payables.kind)) : [];
  const [owners, vehicles, suppliers, employees, events] = await Promise.all([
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
  const origins = await db.select({ id: schema.officialDocuments.id, number: schema.officialDocuments.number }).from(schema.officialDocuments).where(eq(schema.officialDocuments.contractId, c.id));
  const alerts = [...contractAlerts(c, isoDayFromNow(0)), ...scheduleAlerts(payablesSituation(payables, isoDayFromNow(0)))];
  return (
    <>
      <PageHeader
        back={{ href: "/admin/contrats", label: "Contrats" }}
        title={c.title}
        description={
          <span className="flex items-center gap-2">
            <span className="whitespace-nowrap font-mono text-xs">{c.number}</span> <StatusBadge list={CONTRACT_STATUSES} value={c.status} />
            {c.sharedWithParty && c.type === "proprietaire" && <span>· Partagé avec le propriétaire dans son espace</span>}
            {origins.map((o) => (
              <Link key={o.id} href={`/admin/documents/${o.id}`} className="text-gold hover:underline">
                · issu du document {o.number}
              </Link>
            ))}
          </span>
        }
        actions={
          c.fileId && (
            <FileActions src={`/api/files/${c.fileId}`} title={`Contrat ${c.number}`} viewLabel="Voir le document" />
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
      {(c.type === "fournisseur" || c.type === "proprietaire") && (
        <Card title="Échéancier du contrat" className="mb-6">
          {payables.length > 0 ? (
            <PayablesTable rows={payables} penaltyPerDay={c.latePenaltyPerDay} today={isoDayFromNow(0)} />
          ) : (
            <ActionForm action={generateSchedule} className="flex flex-wrap items-end gap-4">
              <input type="hidden" name="contractId" value={c.id} />
              <p className="w-full text-sm text-muted-foreground">
                {c.type === "proprietaire"
                  ? "Génère un forfait par mois entre le début et la fin du contrat, au jour d'échéance indiqué. Chaque forfait réglé devient un versement au propriétaire, visible dans son espace."
                  : "Génère un loyer par mois entre le début et la fin du contrat, au jour d'échéance indiqué, et répartit la caution sur les premières échéances."}
              </p>
              {c.type === "fournisseur" && <TextField name="depositInstallments" type="number" label="Nombre de versements de la caution" defaultValue={1} className="w-56" />}
              <SubmitButton>Générer l&apos;échéancier</SubmitButton>
            </ActionForm>
          )}
        </Card>
      )}
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <ContractForm contract={c} options={{ owners, vehicles, suppliers, employees }} />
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
                    <FileLink src={`/api/files/${ev.fileId}`} title={"Pièce jointe"} className="mt-1 inline-flex items-center gap-1 text-xs text-gold hover:underline">
                      <FileText className="size-3.5" /> Pièce jointe
                    </FileLink>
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
