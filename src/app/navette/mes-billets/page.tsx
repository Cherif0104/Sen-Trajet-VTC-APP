import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusBadge } from "@/components/app/ui";
import { requireTraveller } from "@/server/navette/session";
import { bookingsOfUser } from "@/server/navette/booking";
import { getDb } from "@/server/db";
import { BOOKING_STATUSES, directionLabel, fday, ftime } from "@/lib/navette";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Mes billets" };

export default async function MyTicketsPage() {
  const user = await requireTraveller();
  const rows = await bookingsOfUser(await getDb(), user.id);
  const now = new Date().getTime();
  const upcoming = rows.filter((r) => r.departure.departureAt.getTime() > now - 3 * 3600_000 && ["en_attente_paiement", "confirmee"].includes(r.booking.status));
  const past = rows.filter((r) => !upcoming.includes(r)).reverse();

  const card = (r: (typeof rows)[number]) => (
    <li key={r.booking.id}>
      <Link href={`/navette/mes-billets/${r.booking.reference}`} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-border hover:ring-gold">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground first-letter:uppercase">{fday(r.departure.serviceDate)}</p>
          <p className="font-bold">
            {ftime(r.departure.departureAt)} · {directionLabel(r.departure.direction)}
          </p>
          <p className="text-xs text-muted-foreground">
            {r.booking.reference} · {r.booking.seats} place{r.booking.seats > 1 ? "s" : ""} · {fcfa(r.booking.total)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <StatusBadge list={BOOKING_STATUSES} value={r.booking.status} />
          <ArrowRight className="size-4 text-gold" />
        </div>
      </Link>
    </li>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Mes billets</h1>
        <p className="text-sm text-muted-foreground">Bonjour {user.fullName.split(" ")[0]}.</p>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white px-5 py-10 text-center">
          <p className="font-semibold">Aucune réservation pour le moment.</p>
          <Link href="/navette" className="mt-3 inline-block rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-ink">
            Voir les départs
          </Link>
        </div>
      ) : (
        <>
          <section>
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">À venir</h2>
            {upcoming.length ? <ul className="space-y-2">{upcoming.map(card)}</ul> : <p className="text-sm text-muted-foreground">Aucun trajet à venir.</p>}
          </section>
          {past.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Historique</h2>
              <ul className="space-y-2">{past.map(card)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
