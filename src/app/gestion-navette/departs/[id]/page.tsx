import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { eq, isNotNull } from "drizzle-orm";
import { Card, DataTable, KeyValues, PageHeader, StatusBadge } from "@/components/app/ui";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { bookingsOfDeparture, departureById, routeStops } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { agentBookAction, assignDepartureAction, cancelDepartureAction, openDepartureAction } from "@/server/actions/navette";
import { BOOKING_STATUSES, DEPARTURE_STATUSES, directionLabel, fday, ftime } from "@/lib/navette";
import { fcfa, fdatetime } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Départ" };

export default async function DeparturePage({ params }: PageProps<"/gestion-navette/departs/[id]">) {
  const { id } = await params;
  const user = await requirePermission("navette.view");
  const d = await departureById(id);
  if (!d) notFound();
  const db = await getDb();
  const [vehicles, drivers, bookings, stops, settings] = await Promise.all([
    db.select().from(schema.vehicles).where(isNotNull(schema.vehicles.authorizedCapacity)),
    db.select().from(schema.drivers).where(eq(schema.drivers.status, "actif")),
    bookingsOfDeparture(id),
    routeStops(d.departure.lineId, d.departure.direction),
    getNavetteSettings(),
  ]);
  const dep = d.departure;
  const editable = !["termine", "annule", "en_cours"].includes(dep.status);
  const canManage = can(user.role, "navette.departures");
  const canBook = can(user.role, "navette.bookings") && ["ouvert", "complet"].includes(dep.status) && d.remaining > 0;

  return (
    <>
      <PageHeader
        title={`${ftime(dep.departureAt)} · ${directionLabel(dep.direction)}`}
        description={
          <span>
            <span className="first-letter:uppercase">{fday(dep.serviceDate)}</span> · {dep.reference}
          </span>
        }
        back={{ href: "/gestion-navette/departs", label: "Départs" }}
        actions={<StatusBadge list={DEPARTURE_STATUSES} value={dep.status} />}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card title="Résumé">
            <div className="p-4 md:p-5">
              <KeyValues
                items={[
                  ["Places réservées", `${d.taken} / ${dep.capacity} (${d.remaining} libre${d.remaining > 1 ? "s" : ""})`],
                  ["Tarif", fcfa(dep.price)],
                  ["Véhicule", d.vehicle ? `${d.vehicle.brand} ${d.vehicle.model} · ${d.vehicle.plate ?? "sans immatriculation"} (capacité autorisée ${d.vehicle.authorizedCapacity ?? "—"})` : "Non affecté"],
                  ["Chauffeur", d.driver?.fullName ?? "Non affecté"],
                  ["Départ effectif", dep.actualDepartureAt ? fdatetime(dep.actualDepartureAt) : null],
                  ["Clôture", dep.closedAt ? `${fdatetime(dep.closedAt)}${dep.closingNotes ? ` — ${dep.closingNotes}` : ""}` : null],
                  ["Notes", dep.notes],
                ]}
              />
            </div>
          </Card>

          <Card title={`Passagers (${bookings.length} réservation${bookings.length > 1 ? "s" : ""})`}>
            <div className="p-3 md:p-4">
              <DataTable
                columns={[
                  { key: "ref", label: "Réservation" },
                  { key: "name", label: "Voyageur" },
                  { key: "stops", label: "Montée → descente", mobile: false },
                  { key: "seats", label: "Places" },
                  { key: "status", label: "Statut" },
                ]}
                rows={bookings.map((b) => ({
                  key: b.id,
                  href: `/gestion-navette/reservations/${b.reference}`,
                  cells: {
                    ref: <span className="font-mono text-xs">{b.reference}</span>,
                    name: b.passengerName,
                    stops: `${b.boardStop} → ${b.alightStop}`,
                    seats: b.tickets.length ? b.tickets.map((t) => t.seatNumber).join(", ") : b.seats,
                    status: <StatusBadge list={BOOKING_STATUSES} value={b.status} />,
                  },
                }))}
                empty={<p className="p-4 text-sm text-muted-foreground">Aucune réservation sur ce départ.</p>}
              />
            </div>
          </Card>

          {canBook && (
            <Card title="Réserver pour un voyageur">
              <ActionForm action={agentBookAction} className="grid gap-3 p-4 sm:grid-cols-2 md:p-5">
                <input type="hidden" name="departureId" value={dep.id} />
                <input type="hidden" name="idempotencyKey" value={randomUUID()} />
                <TextField label="Nom du voyageur" name="passengerName" required placeholder="Client Test" />
                <TextField label="Téléphone" name="passengerPhone" type="tel" required placeholder="70 000 00 00" />
                <SelectField label="Montée" name="boardStopId" options={stops.filter((s) => s.pickup).map((s) => ({ value: s.id, label: s.name }))} />
                <SelectField label="Descente" name="alightStopId" options={stops.filter((s) => s.dropoff).map((s) => ({ value: s.id, label: s.name }))} defaultValue={stops.filter((s) => s.dropoff).at(-1)?.id} />
                <SelectField
                  label="Places"
                  name="seats"
                  options={Array.from({ length: Math.min(settings.maxSeatsPerBooking, d.remaining) }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
                />
                <div className="flex items-end">
                  <SubmitButton className="w-full" pendingLabel="Blocage…">
                    Bloquer les places
                  </SubmitButton>
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">La réservation reste « en attente de paiement » jusqu&apos;au rapprochement par un agent habilité.</p>
              </ActionForm>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {canManage && editable && (
            <Card title="Véhicule, chauffeur et capacité">
              <ActionForm action={assignDepartureAction} className="space-y-3 p-4 md:p-5">
                <input type="hidden" name="departureId" value={dep.id} />
                <SelectField
                  label="Véhicule"
                  name="vehicleId"
                  placeholder="— Aucun —"
                  defaultValue={dep.vehicleId}
                  options={vehicles.map((v) => ({ value: v.id, label: `${v.brand} ${v.model} · ${v.plate ?? "—"} (${v.authorizedCapacity} places autorisées)` }))}
                  hint={vehicles.length ? undefined : "Aucun véhicule n'a de capacité autorisée : renseignez-la dans « Véhicules et capacité »."}
                />
                <SelectField label="Chauffeur" name="driverId" placeholder="— Aucun —" defaultValue={dep.driverId} options={drivers.map((x) => ({ value: x.id, label: x.fullName }))} />
                <TextField label="Places vendables" name="capacity" type="number" min={1} defaultValue={dep.capacity || ""} hint="Vide = capacité autorisée du véhicule." />
                <TextField label="Tarif (FCFA)" name="price" type="number" min={0} defaultValue={dep.price} />
                <SubmitButton className="w-full">Enregistrer</SubmitButton>
              </ActionForm>
            </Card>
          )}
          {canManage && ["brouillon", "planifie"].includes(dep.status) && (
            <Card title="Ouverture">
              <ActionForm action={openDepartureAction} className="space-y-3 p-4 md:p-5">
                <input type="hidden" name="departureId" value={dep.id} />
                <p className="text-sm text-muted-foreground">Le départ devient visible et réservable par les voyageurs.</p>
                <SubmitButton className="w-full">Ouvrir à la réservation</SubmitButton>
              </ActionForm>
            </Card>
          )}
          {canManage && editable && (
            <Card title="Annuler le départ">
              <ActionForm action={cancelDepartureAction} className="space-y-3 p-4 md:p-5">
                <input type="hidden" name="departureId" value={dep.id} />
                <TextField label="Motif (communiqué aux voyageurs)" name="reason" required />
                <SubmitButton variant="destructive" className="w-full" pendingLabel="Annulation…">
                  Annuler ce départ
                </SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
