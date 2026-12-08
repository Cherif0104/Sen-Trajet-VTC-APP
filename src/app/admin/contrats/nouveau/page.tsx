import { ContractForm } from "@/components/app/contract-form";
import { Card, PageHeader } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { employeeOptions } from "@/server/queries/hr";
import { CONTRACT_TYPES } from "@/lib/domain";
import { ownerOptions, supplierOptions, vehicleOptions } from "@/server/queries/admin";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { parseContent } from "@/lib/official-documents";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Nouveau contrat" };

export default async function NewContract({ searchParams }: PageProps<"/admin/contrats/nouveau">) {
  await requirePermission("contracts.manage");
  const sp = await searchParams;
  // Contrat issu d'un document officiel accepté : parties, véhicule, intitulé et grille de prix repris tels quels.
  const docId = typeof sp.document === "string" && /^[0-9a-f-]{36}$/i.test(sp.document) ? sp.document : undefined;
  const [doc] = docId ? await (await getDb()).select().from(schema.officialDocuments).where(eq(schema.officialDocuments.id, docId)) : [];
  const content = doc ? parseContent(doc.content) : null;
  const tiers = content?.pricing.tiers ?? [];
  const fromDoc = doc
    ? {
        title: content?.title || undefined,
        amount: tiers.length === 1 ? tiers[0].amount : undefined,
        terms: [`Selon le document officiel ${doc.number}${content?.object ? ` — ${content.object}` : ""}.`, ...tiers.map((t) => `• ${t.label} : ${fcfa(t.amount)} ${t.unit}`.trim())].join("\n"),
        officialDocumentId: doc.id,
      }
    : {};
  const ownerId = typeof sp.proprietaire === "string" ? sp.proprietaire : (doc?.ownerId ?? undefined);
  const customerId = typeof sp.client === "string" ? sp.client : (doc?.customerId ?? undefined);
  const supplierId = typeof sp.fournisseur === "string" ? sp.fournisseur : (doc?.supplierId ?? undefined);
  const vehicleId = typeof sp.vehicule === "string" ? sp.vehicule : (doc?.vehicleId ?? undefined);
  const employeeId = typeof sp.employe === "string" ? sp.employe : undefined;
  const asked = typeof sp.type === "string" && CONTRACT_TYPES.some((t) => t.value === sp.type) ? sp.type : undefined;
  const type = asked ?? (ownerId ? "proprietaire" : supplierId ? "fournisseur" : employeeId ? "travail" : "client");
  const [owners, vehicles, suppliers, employees] = await Promise.all([ownerOptions(), vehicleOptions(), supplierOptions(), employeeOptions()]);
  return (
    <>
      <PageHeader back={{ href: "/admin/contrats", label: "Contrats" }} title="Nouveau contrat" description="Enregistrez ici les contrats rédigés et validés juridiquement ; la plateforme n'en génère pas le texte." />
      <Card>
        <ContractForm options={{ owners, vehicles, suppliers, employees }} defaults={{ type, ownerId, customerId, supplierId, vehicleId, employeeId, ...fromDoc }} />
      </Card>
    </>
  );
}
