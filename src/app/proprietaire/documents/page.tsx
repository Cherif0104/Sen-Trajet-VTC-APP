import Link from "next/link";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { Card, DataTable, EmptyState, PageHeader, StatusBadge } from "@/components/app/ui";
import { getDb, schema } from "@/server/db";
import { OFFICIAL_KINDS, type OfficialKind } from "@/lib/official-documents";
import { OFFICIAL_STATUS_LIST } from "@/lib/official-status";
import { requireRole } from "@/server/auth";
import { getOwnerForUser, ownerDocuments } from "@/server/queries/owner";
import { DOC_STATUSES, docTypeLabel } from "@/lib/domain";
import { fdate } from "@/lib/format";
import { FileLink } from "@/components/app/file-actions";

export const metadata = { title: "Mes documents" };

export default async function OwnerDocumentsPage() {
  const user = await requireRole("proprietaire");
  const owner = await getOwnerForUser(user.id);
  if (!owner) return <EmptyState title="Profil propriétaire introuvable" />;
  const docs = (await ownerDocuments(owner.id)).filter((d) => d.docType !== "photo");
  const today = new Date().toISOString().slice(0, 10);
  // Documents officiels émis à son intention (propositions, contrats proposés, courriers) : lien public du PDF.
  const officials = await (await getDb())
    .select({ id: schema.officialDocuments.id, number: schema.officialDocuments.number, kind: schema.officialDocuments.kind, status: schema.officialDocuments.status, date: schema.officialDocuments.documentDate, token: schema.officialDocuments.shareToken })
    .from(schema.officialDocuments)
    .where(and(eq(schema.officialDocuments.ownerId, owner.id), inArray(schema.officialDocuments.status, ["emis", "envoye", "accepte", "refuse"]), isNotNull(schema.officialDocuments.shareToken)))
    .orderBy(desc(schema.officialDocuments.documentDate));
  return (
    <>
      <PageHeader title="Mes documents" description="Documents transmis pour vos véhicules. Surveillez les dates d'expiration." />
      <DataTable
        columns={[
          { key: "doc", label: "Document" },
          { key: "vehicle", label: "Véhicule" },
          { key: "exp", label: "Expiration" },
          { key: "status", label: "Statut" },
        ]}
        rows={docs.map((d) => ({
          key: d.id,
          cells: {
            doc: (
              <FileLink src={`/api/files/${d.fileId}`} title={docTypeLabel(d.docType)} className="font-medium hover:text-gold">
                {docTypeLabel(d.docType)}
                <span className="block text-xs font-normal text-muted-foreground">{d.fileName}</span>
              </FileLink>
            ),
            vehicle: (
              <Link href={`/proprietaire/vehicules/${d.submission.id}`} className="hover:text-gold">
                {d.submission.brand} {d.submission.model}
              </Link>
            ),
            exp: d.expiresAt ? <span className={d.expiresAt < today ? "font-semibold text-red-600" : ""}>{fdate(d.expiresAt)}</span> : "—",
            status: <StatusBadge list={DOC_STATUSES} value={d.status} />,
          },
        }))}
        empty={<EmptyState title="Aucun document" text="Ajoutez les documents de vos véhicules depuis la page de chaque dossier." />}
      />
      {officials.length > 0 && (
        <Card title="Documents de SENTRAJET PREMIUM" className="mt-6">
          <ul className="-my-2 divide-y divide-border text-sm">
            {officials.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <FileLink src={`/o/${o.token}`} title={`${OFFICIAL_KINDS[o.kind as OfficialKind]?.label ?? "Document"} ${o.number}`} className="font-medium hover:text-gold">
                  {OFFICIAL_KINDS[o.kind as OfficialKind]?.label ?? "Document"}
                  <span className="block text-xs font-normal text-muted-foreground">
                    N° {o.number} · {fdate(o.date)}
                  </span>
                </FileLink>
                <StatusBadge list={OFFICIAL_STATUS_LIST} value={o.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
