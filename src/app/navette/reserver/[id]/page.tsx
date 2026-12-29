import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { requireTraveller } from "@/server/navette/session";
import { departureById, routeStops } from "@/server/navette/queries";
import { getNavetteSettings } from "@/server/navette/common";
import { reserveSeats } from "@/server/actions/navette";
import { directionLabel, fday, ftime } from "@/lib/navette";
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

  return (
    <div className="space-y-5">
      <Link href={`/navette?sens=${d.departure.direction}`} className="text-sm text-muted-foreground hover:text-ink">
        ← Tous les départs
      </Link>
      <section className="rounded-2xl bg-ink p-5 text-white">
        <p className="text-xs text-white/60 first-letter:uppercase">{fday(d.departure.serviceDate)}</p>
        <p className="mt-1 text-3xl font-extrabold tabular-nums">{ftime(d.departure.departureAt)}</p>
        <p className="mt-1 text-sm text-gold">{directionLabel(d.departure.direction)}</p>
        <p className="mt-3 text-sm text-white/70">
          {fcfa(d.departure.price)} la place · {d.remaining} place{d.remaining > 1 ? "s" : ""} restante{d.remaining > 1 ? "s" : ""}
        </p>
      </section>

      {user.role !== "client" ? (
        <div className="rounded-2xl bg-white p-5 text-sm ring-1 ring-border">
          Vous êtes connecté avec un compte d&apos;équipe. Pour réserver pour un voyageur, passez par le{" "}
          <Link href={`/gestion-navette/departs/${d.departure.id}`} className="font-semibold underline">
            back-office navette
          </Link>
          .
        </div>
      ) : !open ? (
        <div className="rounded-2xl bg-white p-5 text-sm ring-1 ring-border">
          <p className="font-semibold">Ce départ n&apos;est plus réservable.</p>
          <p className="mt-1 text-muted-foreground">Il est complet, fermé ou trop proche de l&apos;heure de départ. Choisissez un autre départ.</p>
        </div>
      ) : (
        <ActionForm action={reserveSeats} className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-border">
          <input type="hidden" name="departureId" value={d.departure.id} />
          <input type="hidden" name="idempotencyKey" value={randomUUID()} />
          <SelectField label="Je monte à" name="boardStopId" required options={stops.filter((s) => s.pickup).map((s) => ({ value: s.id, label: s.name }))} defaultValue={stops.find((s) => s.pickup)?.id} />
          <SelectField
            label="Je descends à"
            name="alightStopId"
            required
            options={stops.filter((s) => s.dropoff).map((s) => ({ value: s.id, label: s.name }))}
            defaultValue={stops.filter((s) => s.dropoff).at(-1)?.id}
          />
          <SelectField
            label="Nombre de places"
            name="seats"
            options={Array.from({ length: maxSeats }, (_, i) => ({ value: String(i + 1), label: `${i + 1} place${i ? "s" : ""} · ${fcfa(d.departure.price * (i + 1))}` }))}
            defaultValue="1"
          />
          <TextField label="Nom du voyageur" name="passengerName" defaultValue={user.fullName} autoComplete="name" required />
          <p className="rounded-xl bg-mist px-4 py-3 text-xs text-muted-foreground">
            Vos places sont bloquées {settings.holdMinutes} minutes, le temps de payer. Sans paiement vérifié dans ce délai, elles sont libérées automatiquement.
          </p>
          <SubmitButton className="w-full" pendingLabel="Blocage des places…">
            Bloquer mes places
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
