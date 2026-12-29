import Link from "next/link";
import { Card, DataTable, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { navDashboard } from "@/server/navette/queries";
import { providerStatuses } from "@/server/navette/payments";
import { DEPARTURE_STATUSES, directionLabel, fday, ftime, todayDakar } from "@/lib/navette";

export const metadata = { title: "Aujourd'hui" };

export default async function NavetteDashboard() {
  await requirePermission("navette.view");
  const data = await navDashboard();
  const providers = providerStatuses();
  return (
    <>
      <PageHeader title="Navette Dakar–Thiès" description={<span className="first-letter:uppercase">{fday(todayDakar())}</span>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Départs aujourd'hui" value={data.todayDeps.filter((d) => d.departure.status !== "annule").length} href="/gestion-navette/departs" />
        <StatCard label="Paiements à vérifier" value={data.pending} href="/gestion-navette/reservations?statut=en_attente_paiement" />
        <StatCard label="Réservations confirmées aujourd'hui" value={data.confirmedToday} href="/gestion-navette/reservations?statut=confirmee" />
        <StatCard label="Départs à affecter ou ouvrir" value={data.upcomingUnassigned} href="/gestion-navette/departs" />
      </div>
      <Card title="Départs du jour" className="mb-6">
        <div className="p-3 md:p-4">
          <DataTable
            columns={[
              { key: "time", label: "Départ" },
              { key: "dir", label: "Sens" },
              { key: "seats", label: "Places" },
              { key: "vehicle", label: "Véhicule" },
              { key: "status", label: "Statut" },
            ]}
            rows={data.todayDeps.map((d) => ({
              key: d.departure.id,
              href: `/gestion-navette/departs/${d.departure.id}`,
              cells: {
                time: <span className="font-semibold">{ftime(d.departure.departureAt)}</span>,
                dir: directionLabel(d.departure.direction),
                seats: `${d.taken} / ${d.departure.capacity}`,
                vehicle: d.vehicle ?? "Non affecté",
                status: <StatusBadge list={DEPARTURE_STATUSES} value={d.departure.status} />,
              },
            }))}
            empty={<p className="p-4 text-sm text-muted-foreground">Aucun départ aujourd&apos;hui. <Link href="/gestion-navette/departs" className="underline">Générer les départs</Link></p>}
          />
        </div>
      </Card>
      <Card title="Paiement en ligne">
        <div className="space-y-3 p-4 text-sm md:p-5">
          <p>
            Mode actif : <strong>rapprochement administratif</strong>. Un agent habilité vérifie chaque paiement reçu puis confirme la réservation, avec le moyen et la référence de la transaction.
          </p>
          <ul className="space-y-2">
            {providers.map((p) => (
              <li key={p.id} className="rounded-xl border border-border p-3">
                <p className="font-medium">
                  {p.label} : <span className="text-amber-700">non connecté</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Manque : {p.missing.join(" · ")}</p>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </>
  );
}
