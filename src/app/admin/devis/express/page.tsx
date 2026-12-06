import { PageHeader } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { ExpressQuote } from "@/components/app/market-forms";
import { requirePermission } from "@/server/auth";
import { marketRates, priceHistory } from "@/server/queries/market";
import { pricingVehicles } from "@/server/queries/pricing";
import { getSettings } from "@/server/settings";
import { can } from "@/lib/permissions";

export const metadata = { title: "Devis express" };

export default async function ExpressQuotePage() {
  const user = await requirePermission("quotes.manage");
  const [rates, history, vehicles, settings] = await Promise.all([
    marketRates(true),
    priceHistory(),
    pricingVehicles(),
    getSettings(),
  ]);
  return (
    <>
      <PageHeader
        title="Devis express"
        description="Collez la demande reçue par WhatsApp ou e-mail : la fiche se remplit, les prix du marché et vos prix pratiqués s'affichent, et le devis brouillon est créé en un clic."
        back={{ href: "/admin/devis", label: "Devis" }}
        actions={
          <ButtonLink href="/admin/devis/marche" variant="outline">
            Prix du marché
          </ButtonLink>
        }
      />
      <ExpressQuote
        rates={rates}
        history={history}
        vehicles={vehicles.map((v) => ({ id: v.id, label: v.label, profile: v.profile }))}
        taxRate={settings.finance.taxRate}
        partnerClause={settings.pricing.partnerClause}
        canSaveDefaults={can(user.role, "finance.manage")}
      />
    </>
  );
}
