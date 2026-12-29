import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { ActionForm, SubmitButton, TextAreaField } from "@/components/forms";
import { TicketScanner } from "@/components/navette/ticket-scanner";
import { requireRole } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { bookingsOfDeparture, departureById } from "@/server/navette/queries";
import { displayTicketCode } from "@/server/navette/booking";
import { closeDepartureAction, startDepartureAction } from "@/server/actions/navette";
import { BOARDING_DEPARTURE_STATUSES, DEPARTURE_STATUSES, TICKET_STATUSES, directionLabel, fday, ftime } from "@/lib/navette";

export const metadata = { title: "Départ navette" };

export default async function DriverDeparturePage({ params }: PageProps<"/chauffeur/navette/[id]">) {
  const { id } = await params;
  const user = await requireRole("chauffeur");
  const d = await departureById(id);
  if (!d) notFound();
  const db = await getDb();
  const [mine] = await db
    .select({ id: schema.drivers.id })
    .from(schema.drivers)
    .where(and(eq(schema.drivers.userId, user.id), eq(schema.drivers.id, d.departure.driverId ?? "00000000-0000-0000-0000-000000000000")));
  if (!mine) notFound();
  const bookings = (await bookingsOfDeparture(id)).filter((b) => ["confirmee", "effectuee", "en_attente_paiement"].includes(b.status));
  const tickets = bookings.flatMap((b) => b.tickets.map((t) => ({ ...t, name: b.passengerName, board: b.boardStop, alight: b.alightStop })));
  const unpaid = bookings.filter((b) => b.status === "en_attente_paiement");
  const boarded = tickets.filter((t) => t.status === "utilise").length;
  const boarding = (BOARDING_DEPARTURE_STATUSES as readonly string[]).includes(d.departure.status);

  return (
    <>
      <PageHeader
        title={`${ftime(d.departure.departureAt)} · ${directionLabel(d.departure.direction)}`}
        description={
          <span className="first-letter:uppercase">
            {fday(d.departure.serviceDate)} · {d.vehicle ? `${d.vehicle.brand} ${d.vehicle.model} ${d.vehicle.plate ?? ""}` : "véhicule non affecté"}
          </span>
        }
        back={{ href: "/chauffeur/navette", label: "Mes départs" }}
        actions={<StatusBadge list={DEPARTURE_STATUSES} value={d.departure.status} />}
      />
      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <div className="space-y-4">
          {boarding ? (
            <Card title="Contrôle des billets">
              <div className="p-4">
                <TicketScanner departureId={id} />
              </div>
            </Card>
          ) : (
            <p className="rounded-2xl bg-white p-4 text-sm ring-1 ring-border">Ce départ n&apos;est pas en phase d&apos;embarquement.</p>
          )}
          <p className="rounded-xl bg-mist px-4 py-3 text-xs text-muted-foreground">
            La vente et l&apos;encaissement des places navette se font uniquement par l&apos;application et les agents habilités. Le chauffeur ne vend ni n&apos;encaisse aucune place.
          </p>
        </div>
        <div className="space-y-4">
          <Card title={`Passagers · ${boarded}/${tickets.length} embarqué${boarded > 1 ? "s" : ""}`}>
            {tickets.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">Aucun billet confirmé sur ce départ.</p>
            ) : (
              <ul className="divide-y divide-border">
                {tickets.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {t.name} <span className="text-muted-foreground">· place {t.seatNumber}</span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {t.board} → {t.alight} · <span className="font-mono">{displayTicketCode(t.code)}</span>
                      </p>
                    </div>
                    <StatusBadge list={TICKET_STATUSES} value={t.status} />
                  </li>
                ))}
              </ul>
            )}
            {unpaid.length > 0 && (
              <p className="border-t border-border px-4 py-3 text-xs text-amber-800">
                {unpaid.length} réservation(s) non payée(s) : ces voyageurs n&apos;ont pas de billet et ne peuvent pas embarquer tant qu&apos;un agent n&apos;a pas confirmé le paiement.
              </p>
            )}
          </Card>
          {["ouvert", "complet", "embarquement"].includes(d.departure.status) && (
            <ActionForm action={startDepartureAction}>
              <input type="hidden" name="departureId" value={id} />
              <SubmitButton className="w-full" pendingLabel="Enregistrement…">
                Départ effectif
              </SubmitButton>
            </ActionForm>
          )}
          {boarding && (
            <Card title="Clôturer le départ">
              <ActionForm action={closeDepartureAction} className="space-y-3 p-4">
                <input type="hidden" name="departureId" value={id} />
                <p className="text-sm text-muted-foreground">Les billets non scannés seront marqués « absent ». Action définitive.</p>
                <TextAreaField label="Incidents et observations" name="notes" rows={3} />
                <SubmitButton variant="destructive" className="w-full" pendingLabel="Clôture…">
                  Clôturer
                </SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
