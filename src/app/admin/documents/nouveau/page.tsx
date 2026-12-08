import { eq } from "drizzle-orm";
import { NewOfficialDocumentForm } from "@/components/app/new-official-document-form";
import { Card, PageHeader } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { ownerOptions, supplierOptions } from "@/server/queries/admin";
import { OFFICIAL_KIND_KEYS, type OfficialKind } from "@/lib/official-documents";

export const metadata = { title: "Nouveau document officiel" };

const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export default async function NewOfficialDocument({ searchParams }: PageProps<"/admin/documents/nouveau">) {
  await requirePermission("contracts.manage");
  const sp = await searchParams;
  const kind = OFFICIAL_KIND_KEYS.includes(sp.type as OfficialKind) ? (sp.type as OfficialKind) : "proposition_partenariat";
  const source = isId(sp.fournisseur) ? `fournisseur:${sp.fournisseur}` : isId(sp.proprietaire) ? `proprietaire:${sp.proprietaire}` : isId(sp.client) ? `client:${sp.client}` : "";
  const db = await getDb();
  const [suppliers, owners, customer] = await Promise.all([
    supplierOptions(),
    ownerOptions(),
    isId(sp.client)
      ? db.select({ value: schema.customers.id, label: schema.customers.fullName }).from(schema.customers).where(eq(schema.customers.id, sp.client)).then((r) => r[0])
      : undefined,
  ]);
  return (
    <>
      <PageHeader back={{ href: "/admin/documents", label: "Documents officiels" }} title="Nouveau document officiel" description="Choisissez le modèle et le destinataire : le brouillon est prérempli et chaque clause reste modifiable avant émission." />
      <Card>
        <NewOfficialDocumentForm suppliers={suppliers} owners={owners} defaults={{ kind, source, customer }} />
      </Card>
    </>
  );
}
