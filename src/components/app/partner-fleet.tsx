import Link from "next/link";
import { AlertTriangle, FileCheck2 } from "lucide-react";
import { Card, StatusBadge } from "@/components/app/ui";
import { CONTRACT_STATUSES, PUBLICATION_STATUSES, contractTypeLabel, paymentCategoryLabel, vehicleOwnershipLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import type { PartnerVehicle } from "@/server/queries/partners";

/**
 * Véhicules d'un partenaire avec leur contrat de rattachement. `internal` ajoute les chiffres
 * réservés à la direction (recettes, coûts, résultat, prix d'équilibre) ; l'espace partenaire ne les voit pas.
 */
export function PartnerFleet({ rows, internal, newContractHref }: { rows: PartnerVehicle[]; internal?: boolean; newContractHref?: (vehicleId: string, type: string) => string }) {
  const missing = rows.filter((r) => !r.anchor);
  const totals = rows.reduce((t, r) => ({ revenue: t.revenue + r.revenue, cost: t.cost + r.cost, missions: t.missions + r.missions, days: t.days + r.days }), { revenue: 0, cost: 0, missions: 0, days: 0 });
  return (
    <Card title={`Véhicules (${rows.length})`}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun véhicule rattaché.</p>
      ) : (
        <div className="space-y-4">
          {internal && missing.length > 0 && (
            <p className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {missing.length === 1 ? "1 véhicule roule" : `${missing.length} véhicules roulent`} sans contrat signé ou actif. Sans contrat, l&apos;exploitation expose à une amende : établissez-le avant toute mission.
            </p>
          )}
          {internal && totals.missions > 0 && (
            <div className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
              <Kpi label="Missions clôturées" value={String(totals.missions)} />
              <Kpi label="Jours d'exploitation" value={String(totals.days)} />
              <Kpi label="Recettes" value={fcfa(totals.revenue)} />
              <Kpi label="Résultat" value={fcfa(totals.revenue - totals.cost)} tone={totals.revenue - totals.cost < 0 ? "bad" : "good"} />
            </div>
          )}
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.vehicle.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {internal ? (
                    <Link href={`/admin/vehicules/${r.vehicle.id}`} className="font-semibold hover:text-gold">
                      {r.vehicle.brand} {r.vehicle.model}
                      {r.vehicle.plate && <span className="ml-1 font-mono text-xs text-muted-foreground">{r.vehicle.plate}</span>}
                    </Link>
                  ) : (
                    <span className="font-semibold">
                      {r.vehicle.brand} {r.vehicle.model}
                      {r.vehicle.plate && <span className="ml-1 font-mono text-xs text-muted-foreground">{r.vehicle.plate}</span>}
                    </span>
                  )}
                  <StatusBadge list={PUBLICATION_STATUSES} value={r.vehicle.publicationStatus} />
                </div>
                <p className="text-xs text-muted-foreground">{vehicleOwnershipLabel(r.vehicle.ownership)}</p>
                {!internal ? (
                  <p className={`flex flex-wrap items-center gap-2 ${r.anchor ? "text-emerald-800" : "text-amber-700"}`}>
                    {r.anchor ? <FileCheck2 className="size-4" /> : <AlertTriangle className="size-4" />}
                    {r.anchor ? (r.anchor.sharedWithParty ? `Contrat ${r.anchor.number}` : "Contrat signé") : "Contrat à signer avec SENTRAJET PREMIUM avant toute mission"}
                    {r.anchor && <StatusBadge list={CONTRACT_STATUSES} value={r.anchor.status} />}
                    {r.anchor?.endDate && <span className="text-xs text-muted-foreground">jusqu&apos;au {fdate(r.anchor.endDate)}</span>}
                    {r.missions > 0 && (
                      <span className="text-xs text-muted-foreground">
                        · {r.missions} mission{r.missions > 1 ? "s" : ""} terminée{r.missions > 1 ? "s" : ""} ({r.days} j)
                      </span>
                    )}
                  </p>
                ) : r.anchor ? (
                  <p className="flex flex-wrap items-center gap-2 text-emerald-800">
                    <FileCheck2 className="size-4" />
                    <Link href={`/admin/contrats/${r.anchor.id}`} className="hover:underline">
                      Contrat {r.anchor.number}
                    </Link>
                    <StatusBadge list={CONTRACT_STATUSES} value={r.anchor.status} />
                    {r.anchor.endDate && <span className="text-xs text-muted-foreground">jusqu&apos;au {fdate(r.anchor.endDate)}</span>}
                    {r.anchor.amount ? <span className="text-xs text-muted-foreground">· {fcfa(r.anchor.amount)} / mois</span> : null}
                  </p>
                ) : (
                  <p className="flex flex-wrap items-center gap-2 text-red-700">
                    <AlertTriangle className="size-4" /> Aucun contrat « {contractTypeLabel(r.expectedType)} » signé
                    {newContractHref && (
                      <Link href={newContractHref(r.vehicle.id, r.expectedType)} className="font-semibold text-gold hover:underline">
                        Établir le contrat
                      </Link>
                    )}
                  </p>
                )}
                {internal && (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-mist p-3 text-xs sm:grid-cols-3">
                    <span>
                      Missions : <strong>{r.missions}</strong> ({r.days} j)
                    </span>
                    <span>
                      Recettes : <strong>{fcfa(r.revenue)}</strong>
                    </span>
                    <span>
                      Coûts : <strong>{fcfa(r.cost)}</strong>
                    </span>
                    <span className={r.net < 0 ? "text-destructive" : "text-emerald-700"}>
                      Résultat : <strong>{fcfa(r.net)}</strong>
                    </span>
                    {r.breakEven ? (
                      <span className="col-span-2" title={r.breakEven.source}>
                        Prix d&apos;équilibre : <strong>{fcfa(r.breakEven.perDay)} / jour</strong> <span className="text-muted-foreground">({r.breakEven.source})</span>
                      </span>
                    ) : (
                      <span className="col-span-2 text-muted-foreground">
                        Prix d&apos;équilibre : à calculer — renseignez le{" "}
                        <Link href={`/admin/vehicules/${r.vehicle.id}`} className="text-gold hover:underline">
                          profil de coût du véhicule
                        </Link>{" "}
                        ou le loyer du contrat.
                      </span>
                    )}
                    {r.daysToCoverRent && (
                      <span className="col-span-full">
                        Loyer couvert à partir de <strong>{r.daysToCoverRent} jours</strong> de location par mois au tarif journée Dakar.
                      </span>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl bg-mist p-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`font-semibold ${tone === "bad" ? "text-destructive" : tone === "good" ? "text-emerald-700" : ""}`}>{value}</p>
    </div>
  );
}

/** Totaux des mouvements avec un propriétaire par nature : avances, reversements, cautions… */
export function OwnerMoneySummary({ rows }: { rows: { category: string; direction: string; total: number; n: number }[] }) {
  if (!rows.length) return null;
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
      {rows.map((r) => (
        <div key={`${r.category}-${r.direction}`} className="rounded-xl bg-mist p-2">
          <p className="text-xs text-muted-foreground">
            {paymentCategoryLabel(r.category)}
            {r.direction === "encaissement" ? " (reçu)" : ""} · {r.n}
          </p>
          <p className="font-semibold">{fcfa(r.total)}</p>
        </div>
      ))}
    </div>
  );
}
