import Link from "next/link";
import { ArrowUpDown, ChevronRight, Clock, Users } from "lucide-react";
import { AppMark } from "@/components/navette/brand";
import { InfoSheet } from "@/components/navette/info-sheet";
import { InstallCard } from "@/components/navette/install";
import { publicDepartures, routeStops } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { getCurrentUser } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { dayChip, directionCities, directionLabel, ftime, todayDakar } from "@/lib/navette";
import { fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";

export default async function NavetteHome({ searchParams }: PageProps<"/navette">) {
  const sp = await searchParams;
  const direction = sp.sens === "retour" ? "retour" : "aller";
  const db = await getDb();
  const [user, settings, departures, [line]] = await Promise.all([
    getCurrentUser(),
    getNavetteSettings(),
    publicDepartures({ direction }),
    db.select().from(schema.navLines).limit(1),
  ]);
  const stops = line ? await routeStops(line.id, direction) : [];
  const traveller = user?.role === "client" ? user : null;
  const now = new Date();
  const today = todayDakar(now);
  const days = [...new Set(departures.map((d) => d.serviceDate))];
  const date = typeof sp.date === "string" && days.includes(sp.date) ? sp.date : days[0];
  const list = departures.filter((d) => d.serviceDate === date);
  const cities = directionCities(direction);
  const other = direction === "aller" ? "retour" : "aller";
  const href = (sens: string, day?: string) => `/navette?sens=${sens}${day ? `&date=${day}` : ""}`;

  return (
    <div className="space-y-5 pt-3">
      <header className="flex items-center justify-between">
        <AppMark />
        {traveller ? (
          <Link
            href="/navette/compte"
            aria-label="Mon compte"
            className="grid size-10 place-items-center rounded-full bg-ink text-sm font-bold text-gold"
          >
            {traveller.fullName
              .split(" ")
              .slice(0, 2)
              .map((p) => p[0])
              .join("")
              .toUpperCase()}
          </Link>
        ) : (
          <Link href="/navette/connexion" className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white">
            Se connecter
          </Link>
        )}
      </header>

      <section className="rounded-3xl bg-ink p-5 text-white shadow-xl shadow-black/10">
        <p className="text-sm text-white/60">{traveller ? `Bonjour ${traveller.fullName.split(" ")[0]}` : "Navette Dakar–Thiès"}</p>
        <h1 className="mt-0.5 text-[1.7rem] leading-tight font-bold">Où allez-vous ?</h1>
        <div className="relative mt-4 rounded-2xl bg-white/[0.07] ring-1 ring-white/10">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <span className="size-2.5 rounded-full bg-gold" />
            <div>
              <p className="text-[0.7rem] text-white/50 uppercase">Départ</p>
              <p className="text-lg font-semibold">{cities.from}</p>
            </div>
          </div>
          <div className="ml-[1.3rem] h-px bg-white/10" />
          <div className="flex items-center gap-3 px-4 py-3.5">
            <span className="size-2.5 rounded-[3px] bg-white" />
            <div>
              <p className="text-[0.7rem] text-white/50 uppercase">Arrivée</p>
              <p className="text-lg font-semibold">{cities.to}</p>
            </div>
          </div>
          <Link
            href={href(other)}
            aria-label={`Inverser : ${directionLabel(other)}`}
            className="absolute top-1/2 right-4 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-gold text-ink shadow-lg active:scale-95"
          >
            <ArrowUpDown className="size-5" />
          </Link>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-white/55">
          <Clock className="size-3.5" /> {fcfa(settings.defaultPrice)} la place · réservation jusqu&apos;à {settings.bookingCutoffMinutes} min avant le départ
        </p>
      </section>

      {days.length > 0 && (
        <nav aria-label="Jour du départ" className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4">
          {days.map((d) => (
            <Link
              key={d}
              href={href(direction, d)}
              aria-current={d === date ? "date" : undefined}
              className={cn(
                "shrink-0 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap transition first-letter:uppercase",
                d === date ? "bg-ink text-white" : "bg-white text-graphite ring-1 ring-black/5",
              )}
            >
              {dayChip(d, today)}
            </Link>
          ))}
        </nav>
      )}

      <section aria-labelledby="departs" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 id="departs" className="text-base font-bold">
            Départs
          </h2>
          <InfoSheet
            directionLabel={directionLabel(direction)}
            stops={stops.map((s) => ({ id: s.id, name: s.name }))}
            policies={[settings.cancellationPolicy, settings.luggagePolicy, settings.supportPhone ? `Assistance : ${settings.supportPhone}` : ""]}
          />
        </div>
        {list.length === 0 ? (
          <div className="rounded-3xl bg-white px-6 py-10 text-center ring-1 ring-black/5">
            <p className="font-semibold">Aucun départ ouvert à la réservation</p>
            <p className="mt-1 text-sm text-graphite/60">Les départs apparaissent dès que l&apos;exploitation les ouvre.</p>
            <Link href={href(other)} className="mt-4 inline-block rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white">
              Voir {directionLabel(other)}
            </Link>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {list.map((d) => {
              const closed = d.departureAt.getTime() - settings.bookingCutoffMinutes * 60_000 <= now.getTime();
              const full = d.remaining === 0;
              const disabled = closed || full;
              const body = (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-2xl font-extrabold tracking-tight tabular-nums">{ftime(d.departureAt)}</p>
                    <p className="mt-0.5 text-xs text-graphite/60">{directionLabel(d.direction)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{fcfa(d.price)}</p>
                    <p
                      className={cn(
                        "mt-0.5 flex items-center justify-end gap-1 text-xs font-semibold",
                        disabled ? "text-graphite/50" : d.remaining <= 3 ? "text-amber-700" : "text-emerald-700",
                      )}
                    >
                      <Users className="size-3.5" />
                      {closed ? "Réservation fermée" : full ? "Complet" : `${d.remaining} place${d.remaining > 1 ? "s" : ""}`}
                    </p>
                  </div>
                  {!disabled && <ChevronRight className="size-5 shrink-0 text-graphite/40" aria-hidden />}
                </>
              );
              return (
                <li key={d.id}>
                  {disabled ? (
                    <div className="flex items-center gap-3 rounded-3xl bg-white/60 p-4 opacity-70 ring-1 ring-black/5" aria-disabled>
                      {body}
                    </div>
                  ) : (
                    <Link
                      href={`/navette/reserver/${d.id}`}
                      className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5 transition active:scale-[0.99]"
                    >
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <InstallCard />
    </div>
  );
}
