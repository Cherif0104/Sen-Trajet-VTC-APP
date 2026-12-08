import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { Card, KeyValues, PageHeader, StatusBadge } from "@/components/app/ui";
import { FileActions } from "@/components/app/file-actions";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { WhatsAppComposer } from "@/components/app/whatsapp-composer";
import { OfficialDocumentEditor } from "@/components/app/official-document-editor";
import { OfficialEmailForm } from "@/components/app/official-email-form";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { officialShareUrl } from "@/server/official-documents";
import { deleteOfficialDocument, duplicateOfficialDocument, linkOfficialVehicle, setOfficialStatus } from "@/server/actions/official-documents";
import { ActionForm, SelectField, SubmitButton } from "@/components/forms";
import { ButtonLink } from "@/components/ui/button-link";
import { vehicleOptions } from "@/server/queries/admin";
import { OFFICIAL_KINDS, parseContent, type OfficialKind } from "@/lib/official-documents";
import { OFFICIAL_STATUS_LIST } from "@/lib/official-status";
import { officialDocumentTemplates } from "@/lib/whatsapp";
import { fdate, fdatetime } from "@/lib/format";
import { isDraftNumber } from "@/lib/file-names";

export const metadata = { title: "Document officiel" };

export default async function OfficialDocumentPage({ params }: PageProps<"/admin/documents/[id]">) {
  await requirePermission("contracts.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const [doc] = await db.select().from(schema.officialDocuments).where(eq(schema.officialDocuments.id, id));
  if (!doc) notFound();
  const kind = OFFICIAL_KINDS[doc.kind as OfficialKind];
  const content = parseContent(doc.content);
  const draft = doc.status === "brouillon";
  const open = ["brouillon", "emis", "envoye"].includes(doc.status);
  const decided = doc.status === "accepte" || doc.status === "refuse";
  const title = content.title || kind.label;
  const linked = doc.supplierId
    ? { href: `/admin/fournisseurs/${doc.supplierId}`, label: "Fiche fournisseur" }
    : doc.ownerId
      ? { href: `/admin/proprietaires/${doc.ownerId}`, label: "Fiche propriétaire" }
      : doc.customerId
        ? { href: `/admin/clients/${doc.customerId}`, label: "Fiche client" }
        : null;
  const pdf = `/api/documents/${doc.id}`;
  const [contract, vehicles] = await Promise.all([
    doc.contractId ? db.select({ id: schema.contracts.id, number: schema.contracts.number }).from(schema.contracts).where(eq(schema.contracts.id, doc.contractId)).then((r) => r[0]) : undefined,
    vehicleOptions(true),
  ]);
  const canMakeContract = doc.status === "accepte" && !contract && !!(doc.supplierId || doc.ownerId || doc.customerId);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/documents", label: "Documents officiels" }}
        title={title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{isDraftNumber(doc.number) ? "Brouillon : le numéro est attribué à l'émission" : `N° ${doc.number}`}</span>
            <StatusBadge list={OFFICIAL_STATUS_LIST} value={doc.status} />
            <span className="text-muted-foreground">· {doc.recipient.company || doc.recipient.name}</span>
          </span>
        }
        actions={
          <FileActions src={pdf} title={`${title}${isDraftNumber(doc.number) ? " (brouillon)" : ` ${doc.number}`}`} viewLabel="Voir le PDF" />
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="order-2 min-w-0 lg:order-1">
          <Card title={open ? "Contenu du document" : "Contenu (document clos)"}>
            {!open && <p className="mb-4 text-sm text-muted-foreground">Ce document est {doc.status === "annule" ? "annulé" : "clos"}. Dupliquez-le pour préparer une nouvelle version.</p>}
            <OfficialDocumentEditor id={doc.id} content={content} recipient={doc.recipient} documentDate={doc.documentDate} place={doc.place} notes={doc.notes} readOnly={!open} />
          </Card>
        </div>
        <div className="order-1 space-y-4 lg:order-2">
          <Card title="Émettre et envoyer">
            <div className="space-y-3">
              {draft && (
                <ConfirmActionButton action={setOfficialStatus} fields={{ id: doc.id, status: "emis" }} confirm="Le document reçoit son numéro officiel et le filigrane BROUILLON disparaît du PDF. Enregistrez vos dernières modifications avant de l'émettre." className="w-full">
                  Émettre le document
                </ConfirmActionButton>
              )}
              {open && !draft && doc.shareToken && (
                <WhatsAppComposer
                  kind="document"
                  id={doc.id}
                  phone={doc.recipient.phone || null}
                  recipient="du destinataire"
                  label="Envoyer sur WhatsApp"
                  className="w-full"
                  templates={officialDocumentTemplates({ name: doc.recipient.name, title, number: doc.number, url: officialShareUrl(doc.shareToken) })}
                />
              )}
              {draft && <p className="text-xs text-muted-foreground">L&apos;envoi par WhatsApp est proposé une fois le document émis : le message contient le lien du PDF.</p>}
              {open && <OfficialEmailForm id={doc.id} email={doc.recipient.email ?? ""} issued={!draft} />}
              {open && !draft && (
                <div className="grid grid-cols-2 gap-2">
                  <ConfirmActionButton action={setOfficialStatus} fields={{ id: doc.id, status: "accepte" }} confirm="Marquer ce document comme accepté par le destinataire ?" variant="outline" size="sm">
                    Accepté
                  </ConfirmActionButton>
                  <ConfirmActionButton action={setOfficialStatus} fields={{ id: doc.id, status: "refuse" }} confirm="Marquer ce document comme refusé ?" variant="outline" size="sm">
                    Refusé
                  </ConfirmActionButton>
                </div>
              )}
              {decided && (
                <ConfirmActionButton action={setOfficialStatus} fields={{ id: doc.id, status: "envoye" }} confirm="Revenir au statut « envoyé », en attente de réponse ?" variant="outline" size="sm" className="w-full">
                  Annuler la décision
                </ConfirmActionButton>
              )}
            </div>
          </Card>
          <Card title="Informations">
            <KeyValues
              items={[
                ["Type", kind.label],
                ["Date du document", fdate(doc.documentDate)],
                ["Émis le", doc.issuedAt ? fdatetime(doc.issuedAt) : "—"],
                ["Envoyé le", doc.sentAt ? fdatetime(doc.sentAt) : "—"],
                ["Destinataire", linked ? <Link key="l" href={linked.href} className="text-gold underline-offset-2 hover:underline">{linked.label}</Link> : "Saisi librement"],
                ["Contrat", contract ? <Link key="c" href={`/admin/contrats/${contract.id}`} className="text-gold underline-offset-2 hover:underline">{contract.number}</Link> : "—"],
              ]}
            />
            {canMakeContract && (
              <ButtonLink href={`/admin/contrats/nouveau?document=${doc.id}`} className="mt-4 w-full">
                Créer le contrat à partir de ce document
              </ButtonLink>
            )}
            {doc.status === "accepte" && !contract && !canMakeContract && (
              <p className="mt-3 text-xs text-muted-foreground">Rattachez le destinataire à une fiche (fournisseur, propriétaire ou client) pour en faire un contrat.</p>
            )}
            {(doc.status === "emis" || doc.status === "envoye") && !contract && (
              <p className="mt-3 text-xs text-muted-foreground">Une fois la proposition acceptée par le destinataire, marquez-la « acceptée » : vous pourrez alors créer le contrat à partir de ce document.</p>
            )}
            <ActionForm action={linkOfficialVehicle} className="mt-4 space-y-2">
              <input type="hidden" name="id" value={doc.id} />
              <SelectField name="vehicleId" label="Véhicule concerné" options={vehicles} placeholder="Aucun" defaultValue={doc.vehicleId ?? ""} />
              <SubmitButton size="sm" variant="outline" className="w-full">
                Enregistrer le véhicule
              </SubmitButton>
            </ActionForm>
            <div className="mt-4 flex flex-wrap gap-2">
              <ConfirmActionButton action={duplicateOfficialDocument} fields={{ id: doc.id }} variant="outline" size="sm">
                Dupliquer
              </ConfirmActionButton>
              {open && !draft && (
                <ConfirmActionButton action={setOfficialStatus} fields={{ id: doc.id, status: "annule" }} confirm="Annuler ce document ? Son lien de partage cessera de fonctionner." variant="outline" size="sm">
                  Annuler le document
                </ConfirmActionButton>
              )}
              {draft && (
                <ConfirmActionButton action={deleteOfficialDocument} fields={{ id: doc.id }} confirm="Supprimer définitivement ce brouillon ?" variant="outline" size="sm" className="text-destructive">
                  Supprimer
                </ConfirmActionButton>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
