import Link from "next/link";
import { DataTable, PageHeader, StatusBadge } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { listBookings } from "@/server/navette/queries";
import { BOOKING_STATUSES, directionLabel, ftime, fday } from "@/lib/navette";
import { fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Réservations et paiements" };

export default async function BookingsPage({ searchParams }: PageProps<"/gestion-navette/reservations">) {
  await requirePermission("navette.view");
  const sp = await searchParams;
  const status = typeof sp.statut === "string" && BOOKING_STATUSES.some((s) => s.value === sp.statut) ? sp.statut : "en_attente_paiement";
  const rows = await listBookings({ status });
  const now = new Date().getTime();
  return (
    <>
      <PageHeader title="Réservations et paiements" description="Une réservation n'est confirmée qu'après vérification du paiement par un agent habilité (rapprochement administratif)." />
      <div className="mb-4 flex flex-wrap gap-2">
        {BOOKING_STATUSES.map((s) => (
          <Link
            key={s.value}
            href={`/gestion-navette/reservations?statut=${s.value}`}
            className={cn("rounded-full px-3.5 py-1.5 text-sm ring-1", status === s.value ? "bg-ink text-white ring-ink" : "bg-white ring-border hover:ring-gold")}
          >
            {s.label}
          </Link>
        ))}
      </div>
      <DataTable
        columns={[
          { key: "ref", label: "Réservation" },
          { key: "name", label: "Voyageur" },
          { key: "dep", label: "Départ" },
          { key: "total", label: "Montant" },
          { key: "hold", label: "Bloquée jusqu'à", mobile: status === "en_attente_paiement" },
          { key: "status", label: "Statut" },
        ]}
        rows={rows.map(({ booking: b, departure: d }) => ({
          key: b.id,
          href: `/gestion-navette/reservations/${b.reference}`,
          cells: {
            ref: <span className="font-mono text-xs">{b.reference}</span>,
            name: (
              <span>
                {b.passengerName}
                {b.passengerPhone && <span className="block text-xs text-muted-foreground">{b.passengerPhone}</span>}
              </span>
            ),
            dep: (
              <span>
                {ftime(d.departureAt)} {directionLabel(d.direction)}
                <span className="block text-xs text-muted-foreground first-letter:uppercase">{fday(d.serviceDate)}</span>
              </span>
            ),
            total: fcfa(b.total),
            hold: b.status === "en_attente_paiement" && b.holdExpiresAt ? <span className={b.holdExpiresAt.getTime() < now ? "text-red-700" : ""}>{ftime(b.holdExpiresAt)}</span> : null,
            status: <StatusBadge list={BOOKING_STATUSES} value={b.status} />,
          },
        }))}
        empty={<p className="rounded-2xl border border-dashed border-border bg-white p-6 text-center text-sm text-muted-foreground">Aucune réservation dans cet état.</p>}
      />
    </>
  );
}
