import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { TopBar } from "@/components/navette/chrome";
import { ReservationFlow } from "@/components/navette/reservation-flow";
import { requireTraveller } from "@/server/navette/session";
import { departureById, routeStops } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { directionCities, fday, ftime } from "@/lib/navette";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Réserver" };

export default async function ReservePage({ params }: PageProps<"/navette/reserver/[id]">) {
  const { id } = await params;
  const user = await requireTraveller();
  const d = await departureById(id);
  if (!d) notFound();
  const settings = await getNavetteSettings();
  const stops = await routeStops(d.departure.lineId, d.departure.direction);
  const cutoff = d.departure.departureAt.getTime() - settings.bookingCutoffMinutes * 60_000;
  const open = (d.departure.status === "ouvert" || d.departure.status === "complet") && new Date().getTime() < cutoff && d.remaining > 0;
  const maxSeats = Math.min(settings.maxSeatsPerBooking, d.remaining);
  const cities = directionCities(d.departure.direction);
  const back = `/navette?sens=${d.departure.direction}&date=${d.departure.serviceDate}`;

  return (
    <div className="space-y-3">
      <TopBar back={back} title="Votre trajet" />
      <section className="rounded-3xl bg-ink p-5 text-white">
        <p className="flex items-center gap-1.5 text-xs text-white/60">
          <CalendarDays className="size-3.5" /> <span className="first-letter:uppercase">{fday(d.departure.serviceDate)}</span>
        </p>
        <div className="mt-2 flex items-end justify-between gap-3">
          <div>
            <p className="text-4xl font-extrabold tracking-tight tabular-nums">{ftime(d.departure.departureAt)}</p>
            <p className="mt-1 text-sm font-medium text-gold">
              {cities.from} → {cities.to}
            </p>
          </div>
          <p className="text-right text-sm text-white/70">
            {fcfa(d.departure.price)}
            <br />
            {d.remaining} place{d.remaining > 1 ? "s" : ""} libre{d.remaining > 1 ? "s" : ""}
          </p>
        </div>
      </section>

      {user.role !== "client" ? (
        <div className="rounded-3xl bg-white p-5 text-sm ring-1 ring-black/5">
          Vous êtes connecté avec un compte d&apos;équipe. Pour réserver pour un voyageur, passez par le{" "}
          <Link href={`/gestion-navette/departs/${d.departure.id}`} className="font-semibold underline">
            back-office navette
          </Link>
          .
        </div>
      ) : !open ? (
        <div className="rounded-3xl bg-white p-6 text-center ring-1 ring-black/5">
          <p className="font-semibold">Ce départ n&apos;est plus réservable</p>
          <p className="mt-1 text-sm text-graphite/60">Il est complet, fermé ou trop proche de l&apos;heure de départ.</p>
          <Link href={back} className="mt-4 inline-block rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white">
            Choisir un autre départ
          </Link>
        </div>
      ) : (
        <ReservationFlow
          departureId={d.departure.id}
          idempotencyKey={randomUUID()}
          stops={stops.map((s) => ({ id: s.id, name: s.name, position: s.position, pickup: s.pickup, dropoff: s.dropoff }))}
          price={d.departure.price}
          maxSeats={maxSeats}
          passengerName={user.fullName}
          holdMinutes={settings.holdMinutes}
        />
      )}
    </div>
  );
}
