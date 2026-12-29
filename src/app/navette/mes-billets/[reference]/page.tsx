import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock } from "lucide-react";
import { StatusBadge } from "@/components/app/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { requireTraveller } from "@/server/navette/session";
import { bookingByReference } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { ticketQrSvg } from "@/server/navette/qr";
import { displayTicketCode } from "@/server/navette/booking";
import { cancelMyBooking } from "@/server/actions/navette";
import { BOOKING_STATUSES, TICKET_STATUSES, directionLabel, fday, ftime } from "@/lib/navette";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Ma réservation" };

export default async function MyBookingPage({ params }: PageProps<"/navette/mes-billets/[reference]">) {
  const { reference } = await params;
  const user = await requireTraveller();
  const data = await bookingByReference(decodeURIComponent(reference));
  if (!data || data.booking.userId !== user.id) notFound();
  const settings = await getNavetteSettings();
  const { booking, departure } = data;
  const pending = booking.status === "en_attente_paiement" && (!booking.holdExpiresAt || booking.holdExpiresAt.getTime() > new Date().getTime());
  const expiredHold = booking.status === "en_attente_paiement" && !pending;
  const canCancel = booking.status === "en_attente_paiement" && departure.departureAt.getTime() - new Date().getTime() > settings.clientCancelUntilMinutes * 60_000;
  const qrs = booking.status === "confirmee" ? await Promise.all(data.tickets.filter((t) => t.status === "valide").map(async (t) => ({ t, svg: await ticketQrSvg(t.id) }))) : [];

  return (
    <div className="space-y-5">
      <Link href="/navette/mes-billets" className="text-sm text-muted-foreground hover:text-ink">
        ← Mes billets
      </Link>
      <section className="rounded-2xl bg-ink p-5 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-white/60 first-letter:uppercase">{fday(departure.serviceDate)}</p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums">{ftime(departure.departureAt)}</p>
            <p className="text-sm text-gold">{directionLabel(departure.direction)}</p>
          </div>
          <StatusBadge list={BOOKING_STATUSES} value={expiredHold ? "expiree" : booking.status} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-white/50">Montée</dt>
            <dd>{data.boardStop}</dd>
          </div>
          <div>
            <dt className="text-white/50">Descente</dt>
            <dd>{data.alightStop}</dd>
          </div>
          <div>
            <dt className="text-white/50">Voyageur</dt>
            <dd>{booking.passengerName}</dd>
          </div>
          <div>
            <dt className="text-white/50">Places · total</dt>
            <dd>
              {booking.seats} · {fcfa(booking.total)}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-white/50">Réservation {booking.reference}</p>
      </section>

      {pending && (
        <section className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-border">
          <h2 className="flex items-center gap-2 font-bold">
            <Clock className="size-4 text-gold" /> En attente de paiement
          </h2>
          <p className="text-sm">
            Places bloquées jusqu&apos;à <strong>{booking.holdExpiresAt ? ftime(booking.holdExpiresAt) : "—"}</strong> (heure de Dakar).
          </p>
          <div className="rounded-xl bg-mist p-4 text-sm">
            <p>
              Montant exact : <strong>{fcfa(booking.total)}</strong>
            </p>
            {settings.paymentNumber ? (
              <p>
                Numéro : <strong>{settings.paymentNumber}</strong>
              </p>
            ) : (
              <p className="text-muted-foreground">Le numéro de paiement vous sera communiqué par l&apos;assistance SEN TRAJET.</p>
            )}
            <p>
              Référence à indiquer : <strong>{booking.reference}</strong>
            </p>
          </div>
          <p className="text-sm text-muted-foreground">{settings.paymentInstructions}</p>
          <p className="text-xs text-muted-foreground">
            Le paiement en ligne direct (Wave, Orange Money) n&apos;est pas encore connecté : votre réservation est confirmée uniquement après vérification par un agent.
          </p>
        </section>
      )}

      {expiredHold && (
        <div className="rounded-2xl bg-white p-5 text-sm ring-1 ring-border">
          <p className="font-semibold">Le délai de paiement est dépassé.</p>
          <p className="mt-1 text-muted-foreground">Si vous avez déjà payé, contactez l&apos;assistance avec la référence {booking.reference} : un agent pourra confirmer s&apos;il reste des places.</p>
        </div>
      )}

      {qrs.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-bold">Vos billets</h2>
          <p className="text-sm text-muted-foreground">Présentez le QR code au chauffeur. Chaque billet n&apos;est valable qu&apos;une fois, pour ce départ.</p>
          {qrs.map(({ t, svg }) => (
            <div key={t.id} className="flex flex-col items-center rounded-2xl bg-white p-5 ring-1 ring-border">
              <div className="w-56 max-w-full [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
              <p className="mt-3 font-mono text-xl font-bold tracking-widest">{displayTicketCode(t.code)}</p>
              <p className="text-xs text-muted-foreground">Place {t.seatNumber} · code à donner si le scan ne fonctionne pas</p>
            </div>
          ))}
        </section>
      )}

      {data.tickets.some((t) => t.status !== "valide") && (
        <section className="rounded-2xl bg-white p-5 ring-1 ring-border">
          <h2 className="mb-2 font-bold">État des billets</h2>
          <ul className="space-y-1.5 text-sm">
            {data.tickets.map((t) => (
              <li key={t.id} className="flex items-center justify-between">
                <span>
                  Place {t.seatNumber} · {displayTicketCode(t.code)}
                </span>
                <StatusBadge list={TICKET_STATUSES} value={t.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {canCancel && (
        <ActionForm action={cancelMyBooking} className="space-y-2">
          <input type="hidden" name="bookingId" value={booking.id} />
          <SubmitButton variant="outline" className="w-full" pendingLabel="Annulation…">
            Annuler cette réservation
          </SubmitButton>
        </ActionForm>
      )}
      {booking.status === "confirmee" && <p className="text-center text-xs text-muted-foreground">{settings.cancellationPolicy}</p>}
    </div>
  );
}
