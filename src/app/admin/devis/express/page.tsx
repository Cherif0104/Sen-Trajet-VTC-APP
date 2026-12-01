import { asc } from "drizzle-orm";
import { PageHeader } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { ExpressQuote } from "@/components/app/market-forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { marketRates, priceHistory } from "@/server/queries/market";
import { pricingVehicles } from "@/server/queries/pricing";
import { getSettings } from "@/server/settings";
import { can } from "@/lib/permissions";

export const metadata = { title: "Devis express" };

export default async function ExpressQuotePage() {
  const user = await requirePermission("quotes.manage");
  const db = await getDb();
  const [rates, history, vehicles, customers, settings] = await Promise.all([
    marketRates(true),
    priceHistory(),
    pricingVehicles(),
    db
      .select({ id: schema.customers.id, fullName: schema.customers.fullName, companyName: schema.customers.companyName, phone: schema.customers.phone, email: schema.customers.email, type: schema.customers.type })
      .from(schema.customers)
      .orderBy(asc(schema.customers.fullName))
      .limit(5000),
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
        customers={customers.map((c) => ({ id: c.id, name: c.companyName ?? c.fullName, phone: c.phone, email: c.email, type: c.type }))}
        taxRate={settings.finance.taxRate}
        partnerClause={settings.pricing.partnerClause}
        canSaveDefaults={can(user.role, "finance.manage")}
      />
    </>
  );
}
