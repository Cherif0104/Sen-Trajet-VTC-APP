import { PageHeader } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { QuoteSimulator } from "@/components/app/pricing-forms";
import { requirePermission } from "@/server/auth";
import { customerOptions } from "@/server/queries/admin";
import { pricingVehicles } from "@/server/queries/pricing";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Simulateur de devis" };

export default async function QuoteSimulatorPage() {
  await requirePermission("quotes.manage");
  const [vehicles, customers, settings] = await Promise.all([pricingVehicles(), customerOptions(), getSettings()]);
  return (
    <>
      <PageHeader
        title="Simulateur de devis"
        description="Calculez un prix à partir des coûts réels du véhicule et de votre marge, puis générez le devis du client en un clic. Outil interne : le client ne voit que le devis."
        back={{ href: "/admin/devis", label: "Devis" }}
        actions={
          <ButtonLink href="/admin/devis/tarifs" variant="outline">
            Paramètres tarifaires
          </ButtonLink>
        }
      />
      <QuoteSimulator vehicles={vehicles.map((v) => ({ id: v.id, label: v.label, profile: v.profile }))} customers={customers} taxRate={settings.finance.taxRate} />
    </>
  );
}
