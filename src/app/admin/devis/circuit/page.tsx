import { PageHeader } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { CircuitCalculator } from "@/components/app/circuit-calculator";
import { requirePermission } from "@/server/auth";
import { supplierOptions } from "@/server/queries/admin";
import { pricingVehicles } from "@/server/queries/pricing";
import { getSettings } from "@/server/settings";
import { can } from "@/lib/permissions";

export const metadata = { title: "Circuits et groupes" };

export default async function CircuitPage() {
  const user = await requirePermission("quotes.manage");
  const [vehicles, suppliers, settings] = await Promise.all([pricingVehicles(), supplierOptions(), getSettings()]);
  return (
    <>
      <PageHeader
        title="Circuits et groupes"
        description="Chiffrez un circuit à plusieurs étapes : distances, carburant, chauffeur, frais de route. Comparez vos véhicules et ceux des partenaires, voyez le prix par personne selon l'effectif, puis créez le devis."
        back={{ href: "/admin/devis", label: "Devis" }}
        actions={
          <ButtonLink href="/admin/devis/tarifs" variant="outline">
            Paramètres tarifaires
          </ButtonLink>
        }
      />
      <CircuitCalculator
        vehicles={vehicles.map((v) => ({ id: v.id, label: `${v.brand} ${v.model}`, seats: v.seats, profile: v.profile }))}
        suppliers={suppliers}
        defaults={settings.pricing}
        taxRate={settings.finance.taxRate}
        canSaveDefaults={can(user.role, "finance.manage")}
      />
    </>
  );
}
