import { ContractForm } from "@/components/app/contract-form";
import { Card, PageHeader } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { employeeOptions } from "@/server/queries/hr";
import { CONTRACT_TYPES } from "@/lib/domain";
import { customerOptions, ownerOptions, supplierOptions, vehicleOptions } from "@/server/queries/admin";

export const metadata = { title: "Nouveau contrat" };

export default async function NewContract({ searchParams }: PageProps<"/admin/contrats/nouveau">) {
  await requirePermission("contracts.manage");
  const sp = await searchParams;
  const ownerId = typeof sp.proprietaire === "string" ? sp.proprietaire : undefined;
  const customerId = typeof sp.client === "string" ? sp.client : undefined;
  const supplierId = typeof sp.fournisseur === "string" ? sp.fournisseur : undefined;
  const vehicleId = typeof sp.vehicule === "string" ? sp.vehicule : undefined;
  const employeeId = typeof sp.employe === "string" ? sp.employe : undefined;
  const asked = typeof sp.type === "string" && CONTRACT_TYPES.some((t) => t.value === sp.type) ? sp.type : undefined;
  const type = asked ?? (ownerId ? "proprietaire" : supplierId ? "fournisseur" : employeeId ? "travail" : "client");
  const [customers, owners, vehicles, suppliers, employees] = await Promise.all([customerOptions(), ownerOptions(), vehicleOptions(), supplierOptions(), employeeOptions()]);
  return (
    <>
      <PageHeader back={{ href: "/admin/contrats", label: "Contrats" }} title="Nouveau contrat" description="Enregistrez ici les contrats rédigés et validés juridiquement ; la plateforme n'en génère pas le texte." />
      <Card>
        <ContractForm options={{ customers, owners, vehicles, suppliers, employees }} defaults={{ type, ownerId, customerId, supplierId, vehicleId, employeeId }} />
      </Card>
    </>
  );
}
