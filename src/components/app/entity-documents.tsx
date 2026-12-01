import { FileText } from "lucide-react";
import { Badge, Card } from "@/components/app/ui";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { EntityDocumentForm } from "@/components/app/entity-document-form";
import { deleteEntityDocument } from "@/server/actions/admin-hr";
import type { schema } from "@/server/db";
import { docTypeLabel } from "@/lib/domain";
import { fdate, isoDayFromNow } from "@/lib/format";
import { FileLink } from "@/components/app/file-actions";

type Doc = typeof schema.documents.$inferSelect;

export function EntityDocuments({
  entityType,
  entityId,
  docs,
  docTypes,
  canEdit,
  title = "Dossier documentaire",
}: {
  entityType: "employee" | "customer";
  entityId: string;
  docs: Doc[];
  docTypes: readonly { value: string; label: string }[];
  canEdit: boolean;
  title?: string;
}) {
  const soon = isoDayFromNow(30);
  const today = isoDayFromNow(0);
  return (
    <Card title={`${title} (${docs.length})`}>
      {docs.length === 0 ? (
        <p className="mb-4 text-sm text-muted-foreground">Aucun document pour l&apos;instant.</p>
      ) : (
        <ul className="mb-4 divide-y divide-border text-sm">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 py-2">
              <FileLink src={`/api/files/${d.fileId}`} title={d.label ?? docTypeLabel(d.docType)} className="flex min-w-0 items-center gap-2 hover:text-gold">
                <FileText className="size-4 shrink-0 text-gold" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{d.label ?? docTypeLabel(d.docType)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {docTypeLabel(d.docType)} · ajouté le {fdate(d.createdAt)}
                    {d.expiresAt ? ` · expire le ${fdate(d.expiresAt)}` : ""}
                  </span>
                </span>
              </FileLink>
              <span className="flex shrink-0 items-center gap-1">
                {d.expiresAt && d.expiresAt < today && <Badge tone="danger">Expiré</Badge>}
                {d.expiresAt && d.expiresAt >= today && d.expiresAt <= soon && <Badge tone="warning">Expire bientôt</Badge>}
                {canEdit && (
                  <ConfirmActionButton action={deleteEntityDocument} fields={{ id: d.id }} confirm="Supprimer ce document du dossier ?" size="xs" variant="ghost" className="text-destructive">
                    Retirer
                  </ConfirmActionButton>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {canEdit && <EntityDocumentForm entityType={entityType} entityId={entityId} docTypes={docTypes} />}
    </Card>
  );
}
