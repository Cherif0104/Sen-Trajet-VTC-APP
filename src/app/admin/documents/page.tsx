import { and, desc, eq } from "drizzle-orm";
import { DataTable, EmptyState, FilterBar, FilterSelect, PageHeader, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { qOf } from "@/server/queries/admin";
import { OFFICIAL_KINDS, OFFICIAL_KIND_KEYS, type OfficialKind } from "@/lib/official-documents";
import { OFFICIAL_STATUS_LIST } from "@/lib/official-status";
import { fdate } from "@/lib/format";
import { isDraftNumber } from "@/lib/file-names";

export const metadata = { title: "Documents officiels" };

export default async function OfficialDocumentsPage({ searchParams }: PageProps<"/admin/documents">) {
  await requirePermission("contracts.manage");
  const sp = await searchParams;
  const kind = qOf(sp, "type");
  const status = qOf(sp, "statut");
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.officialDocuments)
    .where(and(kind ? eq(schema.officialDocuments.kind, kind) : undefined, status ? eq(schema.officialDocuments.status, status) : undefined))
    .orderBy(desc(schema.officialDocuments.createdAt))
    .limit(300);
  return (
    <>
      <PageHeader
        title="Documents officiels"
        description="Propositions de partenariat ou de contrat, demandes d'agrément ou de cotation et courriers, sur le modèle des factures : numéro, PDF avec logo et cachet, envoi par WhatsApp ou e-mail."
        actions={<ButtonLink href="/admin/documents/nouveau">Nouveau document</ButtonLink>}
      />
      <FilterBar action="/admin/documents" placeholder="">
        <FilterSelect name="type" value={kind} options={OFFICIAL_KIND_KEYS.map((k) => ({ value: k, label: OFFICIAL_KINDS[k].label }))} placeholder="Tous les types" />
        <FilterSelect name="statut" value={status} options={OFFICIAL_STATUS_LIST} placeholder="Tous les statuts" />
      </FilterBar>
      <DataTable
        columns={[
          { key: "n", label: "Document" },
          { key: "r", label: "Destinataire" },
          { key: "d", label: "Date" },
          { key: "s", label: "Statut" },
        ]}
        rows={rows.map((d) => ({
          key: d.id,
          href: `/admin/documents/${d.id}`,
          cells: {
            n: (
              <span>
                <span className="block font-medium">{d.content.title || OFFICIAL_KINDS[d.kind as OfficialKind]?.label}</span>
                <span className="text-xs text-muted-foreground">
                  {isDraftNumber(d.number) ? "Brouillon sans numéro" : d.number} · {OFFICIAL_KINDS[d.kind as OfficialKind]?.short}
                </span>
              </span>
            ),
            r: d.recipient.company || d.recipient.name,
            d: fdate(d.documentDate),
            s: <StatusBadge list={OFFICIAL_STATUS_LIST} value={d.status} />,
          },
        }))}
        empty={<EmptyState title="Aucun document officiel" text="Créez une proposition, une demande ou un courrier : le PDF reprend la mise en page des factures." action={<ButtonLink href="/admin/documents/nouveau">Nouveau document</ButtonLink>} />}
      />
    </>
  );
}
