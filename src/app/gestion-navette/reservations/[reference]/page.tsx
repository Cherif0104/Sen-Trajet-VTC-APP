import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, DataTable, KeyValues, PageHeader, StatusBadge, Timeline } from "@/components/app/ui";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { bookingByReference } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { displayTicketCode } from "@/server/navette/booking";
import { cancelBookingAction, reconcileAction } from "@/server/actions/navette";
import { BOOKING_STATUSES, PAYMENT_TX_STATUSES, RECONCILIATION_METHODS, TICKET_STATUSES, directionLabel, fday, ftime } from "@/lib/navette";
import { fcfa, fdatetime } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Réservation" };

export default async function BookingPage({ params }: PageProps<"/gestion-navette/reservations/[reference]">) {
  const { reference } = await params;
  const user = await requirePermission("navette.view");
  const data = await bookingByReference(decodeURIComponent(reference));
  if (!data) notFound();
  const settings = await getNavetteSettings();
  const { booking: b, departure: d } = data;
  const canReconcile = can(user.role, "navette.reconcile") && ["en_attente_paiement", "expiree"].includes(b.status) && ["ouvert", "complet", "embarquement"].includes(d.status);
  const canCancel = can(user.role, "navette.bookings") && ["en_attente_paiement", "confirmee"].includes(b.status);
  const methods = RECONCILIATION_METHODS.filter((m) => settings.reconciliationMethods.includes(m.value));
  return (
    <>
      <PageHeader title={`Réservation ${b.reference}`} back={{ href: "/gestion-navette/reservations", label: "Réservations" }} actions={<StatusBadge list={BOOKING_STATUSES} value={b.status} />} />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card title="Voyage">
            <div className="p-4 md:p-5">
              <KeyValues
                items={[
                  ["Voyageur", b.passengerName],
                  ["Téléphone", b.passengerPhone],
                  [
                    "Départ",
                    <Link key="d" href={`/gestion-navette/departs/${d.id}`} className="underline">
                      {ftime(d.departureAt)} {directionLabel(d.direction)} — <span className="first-letter:uppercase">{fday(d.serviceDate)}</span>
                    </Link>,
                  ],
                  ["Montée → descente", `${data.boardStop} → ${data.alightStop}`],
                  ["Places", `${b.seats} × ${fcfa(b.unitPrice)}`],
                  ["Montant dû", <strong key="t">{fcfa(b.total)}</strong>],
                  ["Places bloquées jusqu'à", b.status === "en_attente_paiement" && b.holdExpiresAt ? fdatetime(b.holdExpiresAt) : null],
                  ["Créée le", fdatetime(b.createdAt)],
                ]}
              />
            </div>
          </Card>
          <Card title="Paiements">
            <div className="p-3 md:p-4">
              <DataTable
                columns={[
                  { key: "when", label: "Confirmé le" },
                  { key: "method", label: "Moyen" },
                  { key: "ref", label: "Référence" },
                  { key: "amount", label: "Montant" },
                  { key: "by", label: "Par" },
                  { key: "status", label: "Statut" },
                ]}
                rows={data.transactions.map(({ tx, by }) => ({
                  key: tx.id,
                  cells: {
                    when: tx.confirmedAt ? fdatetime(tx.confirmedAt) : "—",
                    method: RECONCILIATION_METHODS.find((m) => m.value === tx.method)?.label ?? tx.provider,
                    ref: <span className="font-mono text-xs">{tx.externalReference}</span>,
                    amount: fcfa(tx.amount),
                    by: by ?? "—",
                    status: <StatusBadge list={PAYMENT_TX_STATUSES} value={tx.status} />,
                  },
                }))}
                empty={<p className="p-4 text-sm text-muted-foreground">Aucun paiement enregistré.</p>}
              />
            </div>
          </Card>
          {data.tickets.length > 0 && (
            <Card title="Billets">
              <ul className="divide-y divide-border">
                {data.tickets.map((t) => (
                  <li key={t.id} className="flex items-center justify-between px-4 py-3 text-sm md:px-5">
                    <span>
                      Place {t.seatNumber} · <span className="font-mono">{displayTicketCode(t.code)}</span>
                      {t.usedAt && <span className="text-muted-foreground"> · embarqué {fdatetime(t.usedAt)}</span>}
                    </span>
                    <StatusBadge list={TICKET_STATUSES} value={t.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Historique">
            <div className="p-4 md:p-5">
              <Timeline
                items={data.history.map(({ h, by }) => ({
                  id: h.id,
                  title: BOOKING_STATUSES.find((s) => s.value === h.toStatus)?.label ?? h.toStatus,
                  meta: `${fdatetime(h.createdAt)}${by ? ` · ${by}` : ""}`,
                  note: h.note,
                }))}
              />
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          {canReconcile && (
            <Card title="Confirmer le paiement (rapprochement)">
              <ActionForm action={reconcileAction} className="space-y-3 p-4 md:p-5">
                <input type="hidden" name="bookingId" value={b.id} />
                <p className="text-xs text-muted-foreground">
                  Ne confirmez qu&apos;après avoir constaté la réception sur le compte SEN TRAJET (relevé Wave, Orange Money ou banque). Votre nom, l&apos;heure, le moyen et la référence sont enregistrés.
                </p>
                <SelectField label="Moyen" name="method" options={methods} />
                <TextField label="Référence de la transaction" name="reference" required placeholder="Ex. T_ABC123XYZ" />
                <TextField label="Montant reçu (FCFA)" name="amount" type="number" required defaultValue={b.total} />
                <TextAreaField label="Note (facultatif)" name="note" rows={2} />
                <SubmitButton className="w-full" pendingLabel="Confirmation…">
                  Confirmer et émettre les billets
                </SubmitButton>
              </ActionForm>
            </Card>
          )}
          {canCancel && (
            <Card title="Annuler la réservation">
              <ActionForm action={cancelBookingAction} className="space-y-3 p-4 md:p-5">
                <input type="hidden" name="bookingId" value={b.id} />
                <TextField label="Motif" name="reason" required />
                {b.status === "confirmee" && <p className="text-xs text-amber-800">Réservation payée : le remboursement éventuel se traite à part, il est noté dans l&apos;historique.</p>}
                <SubmitButton variant="destructive" className="w-full" pendingLabel="Annulation…">
                  Annuler
                </SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
