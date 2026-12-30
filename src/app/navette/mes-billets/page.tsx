import Link from "next/link";
import { ChevronRight, Ticket } from "lucide-react";
import { StatusBadge } from "@/components/app/ui";
import { requireTraveller } from "@/server/navette/session";
import { bookingsOfUser } from "@/server/navette/booking";
import { getDb } from "@/server/db";
import { BOOKING_STATUSES, directionCities, fday, ftime } from "@/lib/navette";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Mes billets" };

export default async function MyTicketsPage() {
  const user = await requireTraveller();
  const rows = await bookingsOfUser(await getDb(), user.id);
  const now = new Date().getTime();
  const upcoming = rows.filter((r) => r.departure.departureAt.getTime() > now - 3 * 3600_000 && ["en_attente_paiement", "confirmee"].includes(r.booking.status));
  const past = rows.filter((r) => !upcoming.includes(r)).reverse();

  const card = (r: (typeof rows)[number]) => {
    const c = directionCities(r.departure.direction);
    return (
      <li key={r.booking.id}>
        <Link
          href={`/navette/mes-billets/${r.booking.reference}`}
          className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5 transition active:scale-[0.99]"
        >
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ink text-sm font-extrabold text-gold tabular-nums">{ftime(r.departure.departureAt)}</span>
          <div className="min-w-0 flex-1">
            <p className="font-bold">
              {c.from} → {c.to}
            </p>
            <p className="text-xs text-graphite/60 first-letter:uppercase">{fday(r.departure.serviceDate)}</p>
            <p className="text-xs text-graphite/60">
              {r.booking.seats} place{r.booking.seats > 1 ? "s" : ""} · {fcfa(r.booking.total)}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <StatusBadge list={BOOKING_STATUSES} value={r.booking.status} />
            <ChevronRight className="size-4 text-graphite/40" />
          </div>
        </Link>
      </li>
    );
  };

  return (
    <div className="space-y-5 pt-3">
      <h1 className="text-[1.7rem] font-bold">Mes billets</h1>
      {rows.length === 0 ? (
        <div className="rounded-3xl bg-white px-6 py-12 text-center ring-1 ring-black/5">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-gold/15 text-gold-deep">
            <Ticket className="size-6" />
          </span>
          <p className="mt-4 font-semibold">Aucune réservation pour le moment</p>
          <p className="mt-1 text-sm text-graphite/60">Vos billets apparaîtront ici après votre première réservation.</p>
          <Link href="/navette" className="mt-5 inline-block rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white">
            Réserver un trajet
          </Link>
        </div>
      ) : (
        <>
          <section className="space-y-2.5">
            <h2 className="px-1 text-sm font-semibold text-graphite/60">À venir</h2>
            {upcoming.length ? <ul className="space-y-2.5">{upcoming.map(card)}</ul> : <p className="px-1 text-sm text-graphite/60">Aucun trajet à venir.</p>}
          </section>
          {past.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="px-1 text-sm font-semibold text-graphite/60">Historique</h2>
              <ul className="space-y-2.5">{past.map(card)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
