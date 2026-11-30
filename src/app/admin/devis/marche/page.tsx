import { Badge, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { MarketRateForm } from "@/components/app/market-forms";
import { requirePermission } from "@/server/auth";
import { toggleMarketRate } from "@/server/actions/market";
import { marketRates } from "@/server/queries/market";
import { marketUnitLabel } from "@/lib/market";
import { fcfa, fdate } from "@/lib/format";

export const metadata = { title: "Prix du marché" };

export default async function MarketRatesPage() {
  await requirePermission("quotes.manage");
  const rates = await marketRates();
  return (
    <>
      <PageHeader
        title="Prix du marché"
        description="Les prix que vous observez chez les concurrents et en gare routière, avec leur source. Le devis express s'en sert pour proposer un prix, et une remise aux clients professionnels."
        back={{ href: "/admin/devis", label: "Devis" }}
        actions={<ButtonLink href="/admin/devis/express">Devis express</ButtonLink>}
      />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="min-w-0 space-y-3">
          {rates.length === 0 ? (
            <EmptyState title="Grille vide" text="Ajoutez une première référence : trajet, fourchette de prix observée et source. Exemple : une place sur un trajet, de 15 000 à 20 000 FCFA selon vos relevés." />
          ) : (
            rates.map((r) => (
              <Card key={r.id} className={r.active ? "" : "opacity-60"}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {r.label} {!r.active && <Badge tone="muted">Retirée</Badge>}
                    </p>
                    <p className="text-sm">
                      {fcfa(r.minPrice)} à {fcfa(r.maxPrice)} HT {marketUnitLabel(r.unit)}
                      {r.proDiscountPct > 0 && <span className="text-muted-foreground"> · remise pro {r.proDiscountPct} %</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[r.origin && r.destination && r.origin !== r.destination ? `${r.origin} → ${r.destination}` : (r.origin ?? r.destination), r.vehicleType, r.source, r.observedAt ? `relevé du ${fdate(r.observedAt)}` : null].filter(Boolean).join(" · ") || "Source non renseignée"}
                    </p>
                  </div>
                  <ConfirmActionButton action={toggleMarketRate} fields={{ id: r.id }} confirm={r.active ? "Retirer cette référence de l'évaluateur ? Elle reste dans la grille." : "Réactiver cette référence ?"} variant="ghost" size="sm">
                    {r.active ? "Retirer" : "Réactiver"}
                  </ConfirmActionButton>
                </div>
                <details className="mt-3 border-t border-border pt-3">
                  <summary className="cursor-pointer text-sm text-gold">Modifier</summary>
                  <div className="mt-3">
                    <MarketRateForm rate={r} />
                  </div>
                </details>
              </Card>
            ))
          )}
        </div>
        <Card title="Ajouter une référence" className="h-fit">
          <MarketRateForm />
        </Card>
      </div>
    </>
  );
}
