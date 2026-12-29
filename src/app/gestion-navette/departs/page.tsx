import { Card, DataTable, PageHeader, StatusBadge } from "@/components/app/ui";
import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { departuresBetween } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { generateDeparturesAction } from "@/server/actions/navette";
import { DEPARTURE_STATUSES, addDays, directionLabel, fday, ftime, todayDakar } from "@/lib/navette";
import { fcfa } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Départs" };

export default async function DeparturesPage({ searchParams }: PageProps<"/gestion-navette/departs">) {
  const user = await requirePermission("navette.view");
  const sp = await searchParams;
  const from = typeof sp.du === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.du) ? sp.du : todayDakar();
  const settings = await getNavetteSettings();
  const rows = await departuresBetween(from, addDays(from, 14));
  return (
    <>
      <PageHeader title="Départs" description="Chaque départ est une instance datée d'un horaire : véhicule, chauffeur et capacité y sont affectés avant l'ouverture à la réservation." />
      {can(user.role, "navette.departures") && (
        <Card title="Générer les départs" className="mb-6">
          <ActionForm action={generateDeparturesAction} className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end md:p-5">
            <TextField label="À partir du" name="from" type="date" defaultValue={from} />
            <TextField label="Nombre de jours" name="days" type="number" min={1} max={60} defaultValue={settings.generationDays} />
            <SubmitButton pendingLabel="Génération…">Générer</SubmitButton>
          </ActionForm>
          <p className="px-4 pb-4 text-xs text-muted-foreground md:px-5">Les départs existants ne sont jamais dupliqués. Les nouveaux départs sont « planifiés » : affectez un véhicule et un chauffeur, puis ouvrez-les.</p>
        </Card>
      )}
      <DataTable
        columns={[
          { key: "when", label: "Départ" },
          { key: "dir", label: "Sens" },
          { key: "seats", label: "Réservées / capacité" },
          { key: "vehicle", label: "Véhicule", mobile: false },
          { key: "driver", label: "Chauffeur", mobile: false },
          { key: "price", label: "Tarif", mobile: false },
          { key: "status", label: "Statut" },
        ]}
        rows={rows.map((d) => ({
          key: d.departure.id,
          href: `/gestion-navette/departs/${d.departure.id}`,
          cells: {
            when: (
              <span>
                <span className="font-semibold">{ftime(d.departure.departureAt)}</span> <span className="text-muted-foreground first-letter:uppercase">{fday(d.departure.serviceDate)}</span>
              </span>
            ),
            dir: directionLabel(d.departure.direction),
            seats: `${d.taken} / ${d.departure.capacity}`,
            vehicle: d.vehicle ? `${d.vehicleName ?? ""} · ${d.vehicle}` : "—",
            driver: d.driver ?? "—",
            price: fcfa(d.departure.price),
            status: <StatusBadge list={DEPARTURE_STATUSES} value={d.departure.status} />,
          },
        }))}
        empty={<p className="rounded-2xl border border-dashed border-border bg-white p-6 text-center text-sm text-muted-foreground">Aucun départ sur ces 14 jours. Générez-les à partir des horaires actifs.</p>}
      />
    </>
  );
}
