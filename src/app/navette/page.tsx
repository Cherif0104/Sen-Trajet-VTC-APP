import Link from "next/link";
import { ArrowRight, Clock, MapPin, ShieldCheck, Ticket, Wallet } from "lucide-react";
import { publicDepartures, routeStops } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { getDb, schema } from "@/server/db";
import { DIRECTIONS, directionLabel, fday, ftime } from "@/lib/navette";
import { fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";

export default async function NavetteHome({ searchParams }: PageProps<"/navette">) {
  const sp = await searchParams;
  const direction = sp.sens === "retour" ? "retour" : "aller";
  const db = await getDb();
  const [settings, departures, [line]] = await Promise.all([getNavetteSettings(), publicDepartures({ direction }), db.select().from(schema.navLines).limit(1)]);
  const stops = line ? await routeStops(line.id, direction) : [];
  const byDay = new Map<string, typeof departures>();
  for (const d of departures) byDay.set(d.serviceDate, [...(byDay.get(d.serviceDate) ?? []), d]);

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl bg-ink px-5 py-7 text-white sm:px-8">
        <p className="text-xs font-semibold tracking-[0.2em] text-gold uppercase">Navette Dakar–Thiès</p>
        <h1 className="mt-2 font-display text-3xl leading-tight font-semibold sm:text-4xl">Votre place assurée entre Thiès et Dakar.</h1>
        <p className="mt-3 max-w-xl text-sm text-white/70">
          Choisissez votre départ, bloquez vos places, payez par mobile money : votre billet QR arrive dès que le paiement est vérifié.
        </p>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/80">
          <span className="flex items-center gap-1.5">
            <Wallet className="size-4 text-gold" /> {fcfa(settings.defaultPrice)} la place
          </span>
          <span className="flex items-center gap-1.5">
            <Clock className="size-4 text-gold" /> Réservation jusqu&apos;à {settings.bookingCutoffMinutes} min avant le départ
          </span>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 ring-1 ring-border" role="tablist" aria-label="Sens du trajet">
        {DIRECTIONS.map((d) => (
          <Link
            key={d.value}
            href={`/navette?sens=${d.value}`}
            role="tab"
            aria-selected={direction === d.value}
            className={cn("rounded-xl py-3 text-center text-sm font-semibold transition-colors", direction === d.value ? "bg-ink text-white" : "text-graphite hover:bg-mist")}
          >
            {d.label}
          </Link>
        ))}
      </div>

      <section aria-labelledby="departs" className="space-y-4">
        <h2 id="departs" className="text-lg font-bold">
          Prochains départs · {directionLabel(direction)}
        </h2>
        {byDay.size === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-white px-5 py-10 text-center">
            <p className="font-semibold">Aucun départ ouvert à la réservation pour le moment.</p>
            <p className="mt-1 text-sm text-muted-foreground">Les départs apparaissent ici dès que l&apos;exploitation les ouvre. Revenez bientôt ou essayez l&apos;autre sens.</p>
          </div>
        ) : (
          [...byDay.entries()].map(([day, list]) => (
            <div key={day}>
              <p className="mb-2 text-sm font-semibold text-muted-foreground first-letter:uppercase">{fday(day)}</p>
              <ul className="space-y-2">
                {list.map((d) => {
                  const full = d.remaining === 0;
                  return (
                    <li key={d.id}>
                      <Link
                        href={full ? "#" : `/navette/reserver/${d.id}`}
                        aria-disabled={full}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-border transition",
                          full ? "pointer-events-none opacity-60" : "hover:ring-gold",
                        )}
                      >
                        <div>
                          <p className="text-2xl font-extrabold tabular-nums">{ftime(d.departureAt)}</p>
                          <p className="text-xs text-muted-foreground">{directionLabel(d.direction)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">{fcfa(d.price)}</p>
                          <p className={cn("text-xs font-medium", full ? "text-red-700" : d.remaining <= 3 ? "text-amber-700" : "text-emerald-700")}>
                            {full ? "Complet" : `${d.remaining} place${d.remaining > 1 ? "s" : ""} restante${d.remaining > 1 ? "s" : ""}`}
                          </p>
                        </div>
                        {!full && <ArrowRight className="size-5 shrink-0 text-gold" aria-hidden />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      {stops.length > 0 && (
        <section className="rounded-2xl bg-white p-5 ring-1 ring-border">
          <h2 className="flex items-center gap-2 font-bold">
            <MapPin className="size-4 text-gold" /> Arrêts · {directionLabel(direction)}
          </h2>
          <ol className="mt-3 space-y-0">
            {stops.map((s, i) => (
              <li key={s.id} className="relative flex gap-3 pb-3 last:pb-0">
                <span className="relative flex flex-col items-center">
                  <span className={cn("mt-1 size-2.5 rounded-full", i === 0 || i === stops.length - 1 ? "bg-gold" : "bg-graphite/40")} />
                  {i < stops.length - 1 && <span className="mt-1 w-px flex-1 bg-border" />}
                </span>
                <span className="text-sm">{s.name}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">Heures de passage aux arrêts communiquées après validation de l&apos;itinéraire.</p>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: Ticket, title: "1. Réservez", text: "Choisissez le départ, vos arrêts et le nombre de places." },
          { icon: Wallet, title: "2. Payez", text: `Vos places sont bloquées ${settings.holdMinutes} minutes, le temps de payer par mobile money.` },
          { icon: ShieldCheck, title: "3. Embarquez", text: "Après vérification du paiement, présentez votre billet QR au chauffeur." },
        ].map((s) => (
          <div key={s.title} className="rounded-2xl bg-white p-4 ring-1 ring-border">
            <s.icon className="size-5 text-gold" />
            <p className="mt-2 font-semibold">{s.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
          </div>
        ))}
      </section>

      <section className="space-y-2 rounded-2xl bg-white p-5 text-sm ring-1 ring-border">
        <h2 className="font-bold">Bon à savoir</h2>
        <p className="text-muted-foreground">{settings.cancellationPolicy}</p>
        <p className="text-muted-foreground">{settings.luggagePolicy}</p>
        {settings.supportPhone && <p>Assistance : {settings.supportPhone}</p>}
      </section>
    </div>
  );
}
