import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { PricingProfileForm } from "@/components/app/pricing-forms";
import { requirePermission } from "@/server/auth";
import { pricingVehicles } from "@/server/queries/pricing";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Paramètres tarifaires" };

export default async function PricingSettings() {
  await requirePermission("finance.manage");
  const vehicles = await pricingVehicles();
  return (
    <>
      <PageHeader
        title="Paramètres tarifaires"
        description="Les coûts réels de chaque véhicule servent de base au simulateur de devis. Chaque modèle a sa propre consommation, son carburant et son entretien."
        back={{ href: "/admin/devis", label: "Devis" }}
        actions={<ButtonLink href="/admin/devis/simulateur">Ouvrir le simulateur</ButtonLink>}
      />
      {vehicles.length === 0 ? (
        <EmptyState title="Aucun véhicule" text="Ajoutez d'abord un véhicule à la flotte." />
      ) : (
        <div className="space-y-4">
          {vehicles.map((v) => {
            const isHiace = /hiace/i.test(`${v.brand} ${v.model}`);
            return (
              <Card key={v.id} id={v.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    {v.label}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${v.profile ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{v.profile ? "Paramétré" : "À paramétrer"}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <PricingProfileForm
                    vehicleId={v.id}
                    profile={v.profile}
                    hints={{
                      vehicleCost: v.contract ? `${v.contract.kind} du contrat ${v.contract.number} : ${fcfa(v.contract.monthly)} par mois, soit ${fcfa(Math.round(v.contract.monthly / 30))} par jour sur 30 jours.` : undefined,
                      fuel: isHiace ? "Votre étude Hiace : 104,19 FCFA par km. À ajuster si le prix du gasoil change." : undefined,
                    }}
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
