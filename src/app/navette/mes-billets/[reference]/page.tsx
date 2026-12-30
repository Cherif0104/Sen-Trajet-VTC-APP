import { notFound } from "next/navigation";
import { Clock, ShieldCheck } from "lucide-react";
import { StatusBadge } from "@/components/app/ui";
import { TopBar } from "@/components/navette/chrome";
import { CancelBooking, CopyReference, Tickets } from "@/components/navette/ticket-view";
import { requireTraveller } from "@/server/navette/session";
import { bookingByReference } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { ticketQrSvg } from "@/server/navette/qr";
import { displayTicketCode } from "@/server/navette/booking";
import { BOOKING_STATUSES, TICKET_STATUSES, directionCities, fday, ftime } from "@/lib/navette";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Ma réservation" };

export default async function MyBookingPage({ params }: PageProps<"/navette/mes-billets/[reference]">) {
  const { reference } = await params;
  const user = await requireTraveller();
  const data = await bookingByReference(decodeURIComponent(reference));
  if (!data || data.booking.userId !== user.id) notFound();
  const settings = await getNavetteSettings();
  const { booking, departure } = data;
  const now = new Date().getTime();
  const pending = booking.status === "en_attente_paiement" && (!booking.holdExpiresAt || booking.holdExpiresAt.getTime() > now);
  const expiredHold = booking.status === "en_attente_paiement" && !pending;
  const canCancel = booking.status === "en_attente_paiement" && departure.departureAt.getTime() - now > settings.clientCancelUntilMinutes * 60_000;
  const valid = booking.status === "confirmee" ? data.tickets.filter((t) => t.status === "valide") : [];
  const qrs = await Promise.all(valid.map(async (t) => ({ id: t.id, code: displayTicketCode(t.code), seat: t.seatNumber, svg: await ticketQrSvg(t.id) })));
  const cities = directionCities(departure.direction);

  return (
    <div className="space-y-3">
      <TopBar back="/navette/mes-billets" title={booking.reference} />

      <section className="rounded-3xl bg-ink p-5 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-white/60 first-letter:uppercase">{fday(departure.serviceDate)}</p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums">{ftime(departure.departureAt)}</p>
            <p className="mt-1 text-sm font-medium text-gold">
              {cities.from} → {cities.to}
            </p>
          </div>
          <StatusBadge list={BOOKING_STATUSES} value={expiredHold ? "expiree" : booking.status} />
        </div>
        <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-sm">
          <p className="flex items-center gap-3">
            <span className="size-2 rounded-full bg-gold" /> {data.boardStop}
          </p>
          <p className="flex items-center gap-3">
            <span className="size-2 rounded-[2px] bg-white" /> {data.alightStop}
          </p>
        </div>
        <p className="mt-4 text-xs text-white/55">
          {booking.passengerName} · {booking.seats} place{booking.seats > 1 ? "s" : ""} · {fcfa(booking.total)}
        </p>
      </section>

      {pending && (
        <section className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-black/5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-gold/15 text-gold-deep">
              <Clock className="size-5" />
            </span>
            <div>
              <p className="font-bold">À payer avant {booking.holdExpiresAt ? ftime(booking.holdExpiresAt) : "—"}</p>
              <p className="text-xs text-graphite/60">Heure de Dakar · ensuite les places sont libérées</p>
            </div>
          </div>
          <dl className="divide-y divide-black/5 rounded-2xl bg-ivory px-4 text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-graphite/60">Montant exact</dt>
              <dd className="font-bold">{fcfa(booking.total)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-graphite/60">Numéro</dt>
              <dd className="text-right font-bold">{settings.paymentNumber || "communiqué par l'assistance"}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-graphite/60">Référence</dt>
              <dd className="flex items-center gap-2 font-bold whitespace-nowrap">
                {booking.reference} <CopyReference value={booking.reference} />
              </dd>
            </div>
          </dl>
          <p className="text-sm text-graphite/70">{settings.paymentInstructions}</p>
          <p className="text-xs text-graphite/55">
            Le paiement direct dans l&apos;application (Wave, Orange Money) n&apos;est pas encore connecté : votre billet apparaît ici dès qu&apos;un agent a vérifié la réception.
          </p>
        </section>
      )}

      {expiredHold && (
        <div className="rounded-3xl bg-white p-5 text-sm ring-1 ring-black/5">
          <p className="font-semibold">Le délai de paiement est dépassé.</p>
          <p className="mt-1 text-graphite/60">Si vous avez déjà payé, contactez l&apos;assistance avec la référence {booking.reference} : un agent pourra confirmer s&apos;il reste des places.</p>
        </div>
      )}

      {qrs.length > 0 && (
        <section className="space-y-3">
          <p className="flex items-center gap-2 px-1 text-sm font-semibold">
            <ShieldCheck className="size-4 text-emerald-700" /> Billet{qrs.length > 1 ? "s" : ""} à présenter au chauffeur
          </p>
          <Tickets
            tickets={qrs}
            meta={{
              time: ftime(departure.departureAt),
              day: fday(departure.serviceDate),
              from: cities.from,
              to: cities.to,
              board: data.boardStop,
              alight: data.alightStop,
              passenger: booking.passengerName,
              reference: booking.reference,
            }}
          />
        </section>
      )}

      {data.tickets.some((t) => t.status !== "valide") && (
        <section className="rounded-3xl bg-white p-5 ring-1 ring-black/5">
          <h2 className="mb-2 font-bold">État des billets</h2>
          <ul className="space-y-2 text-sm">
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

      {canCancel && <CancelBooking bookingId={booking.id} />}
      {booking.status === "confirmee" && <p className="px-1 text-center text-xs text-graphite/55">{settings.cancellationPolicy}</p>}
    </div>
  );
}
