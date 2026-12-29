import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/app/ui";
import { requireRole } from "@/server/auth";
import { driverDepartures } from "@/server/navette/queries";
import { DEPARTURE_STATUSES, directionLabel, fday, ftime } from "@/lib/navette";

export const metadata = { title: "Navette" };

export default async function DriverNavettePage() {
  const user = await requireRole("chauffeur");
  const rows = await driverDepartures(user.id);
  return (
    <>
      <PageHeader title="Navette" description="Vos départs d'aujourd'hui et des deux prochains jours." />
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white px-5 py-10 text-center text-sm text-muted-foreground">Aucun départ navette ne vous est affecté pour le moment.</div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.departure.id}>
              <Link href={`/chauffeur/navette/${r.departure.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-border hover:ring-gold">
                <div>
                  <p className="text-xs text-muted-foreground first-letter:uppercase">{fday(r.departure.serviceDate)}</p>
                  <p className="text-2xl font-extrabold tabular-nums">{ftime(r.departure.departureAt)}</p>
                  <p className="text-sm">{directionLabel(r.departure.direction)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {r.vehicle ?? "Véhicule non affecté"} · {r.boarded}/{r.passengers} embarqué{r.boarded > 1 ? "s" : ""}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <StatusBadge list={DEPARTURE_STATUSES} value={r.departure.status} />
                  <span className="flex items-center gap-1 text-sm font-semibold text-gold-deep">
                    Voir les passagers <ArrowRight className="size-4" />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
