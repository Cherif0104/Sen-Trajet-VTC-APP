"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, ChevronRight, Loader2, Minus, Plus } from "lucide-react";
import { ActionForm } from "@/components/forms";
import { BottomSheet } from "./bottom-sheet";
import { reserveSeats } from "@/server/actions/navette";
import { fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";

type Stop = { id: string; name: string; position: number; pickup: boolean; dropoff: boolean };

function StopPicker({
  label,
  dot,
  stops,
  value,
  onChange,
}: {
  label: string;
  dot: string;
  stops: Stop[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = stops.find((s) => s.id === value);
  return (
    <BottomSheet
      title={label}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button type="button" className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
          <span className={cn("size-2.5 shrink-0", dot)} />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.7rem] text-graphite/55 uppercase">{label}</span>
            <span className="block truncate font-semibold">{current?.name ?? "Choisir"}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-graphite/40" />
        </button>
      }
    >
      <ul role="listbox" aria-label={label} className="-mx-2">
        {stops.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              role="option"
              aria-selected={s.id === value}
              onClick={() => {
                onChange(s.id);
                setOpen(false);
              }}
              className={cn("flex w-full items-center gap-3 rounded-2xl px-3 py-3.5 text-left text-[0.95rem]", s.id === value ? "bg-ivory font-semibold" : "active:bg-ivory")}
            >
              <span className="min-w-0 flex-1">{s.name}</span>
              {s.id === value && <Check className="size-5 text-gold-deep" />}
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}

function SubmitBar({ seats, total }: { seats: number; total: number }) {
  const { pending } = useFormStatus();
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/5 bg-white/95 pb-safe backdrop-blur">
      <div className="mx-auto flex max-w-lg items-center gap-4 px-4 py-3">
        <div className="shrink-0">
          <p className="text-xs text-graphite/60">Total</p>
          <p className="text-lg font-extrabold tabular-nums">{fcfa(total)}</p>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-ink text-base font-semibold text-white disabled:opacity-70"
        >
          {pending ? <Loader2 className="size-5 animate-spin" /> : null}
          {pending ? "Blocage des places…" : `Bloquer ${seats} place${seats > 1 ? "s" : ""}`}
        </button>
      </div>
    </div>
  );
}

export function ReservationFlow({
  departureId,
  idempotencyKey,
  stops,
  price,
  maxSeats,
  passengerName,
  holdMinutes,
}: {
  departureId: string;
  idempotencyKey: string;
  stops: Stop[];
  price: number;
  maxSeats: number;
  passengerName: string;
  holdMinutes: number;
}) {
  const pickups = stops.filter((s) => s.pickup);
  const [board, setBoard] = useState(pickups[0]?.id ?? "");
  const boardPos = stops.find((s) => s.id === board)?.position ?? -1;
  const dropoffs = stops.filter((s) => s.dropoff && s.position > boardPos);
  const [alight, setAlight] = useState(stops.filter((s) => s.dropoff).at(-1)?.id ?? "");
  const alightValid = dropoffs.some((s) => s.id === alight) ? alight : (dropoffs.at(-1)?.id ?? "");
  const [seats, setSeats] = useState(1);
  const [name, setName] = useState(passengerName);

  return (
    <ActionForm action={reserveSeats} toastOnSuccess={false} className="space-y-3">
      <input type="hidden" name="departureId" value={departureId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="boardStopId" value={board} />
      <input type="hidden" name="alightStopId" value={alightValid} />
      <input type="hidden" name="seats" value={seats} />

      <section className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/5">
        <StopPicker label="Je monte à" dot="rounded-full bg-gold" stops={pickups} value={board} onChange={setBoard} />
        <div className="ml-[1.3rem] h-px bg-black/5" />
        <StopPicker label="Je descends à" dot="rounded-[3px] bg-ink" stops={dropoffs} value={alightValid} onChange={setAlight} />
      </section>

      <section className="flex items-center justify-between rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5">
        <div>
          <p className="font-semibold">Places</p>
          <p className="text-xs text-graphite/60">
            {fcfa(price)} la place · {maxSeats} au plus
          </p>
        </div>
        <div className="flex items-center gap-3" role="group" aria-label="Nombre de places">
          <button
            type="button"
            onClick={() => setSeats((n) => Math.max(1, n - 1))}
            disabled={seats <= 1}
            aria-label="Une place de moins"
            className="grid size-10 place-items-center rounded-full bg-ivory disabled:opacity-40"
          >
            <Minus className="size-4" />
          </button>
          <span className="w-6 text-center text-xl font-bold tabular-nums" aria-live="polite">
            {seats}
          </span>
          <button
            type="button"
            onClick={() => setSeats((n) => Math.min(maxSeats, n + 1))}
            disabled={seats >= maxSeats}
            aria-label="Une place de plus"
            className="grid size-10 place-items-center rounded-full bg-ivory disabled:opacity-40"
          >
            <Plus className="size-4" />
          </button>
        </div>
      </section>

      <label className="block rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5">
        <span className="text-[0.7rem] text-graphite/55 uppercase">Nom du voyageur</span>
        <input
          name="passengerName"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
          className="mt-0.5 block w-full bg-transparent text-base font-semibold outline-none"
        />
      </label>

      <p className="px-1 text-xs leading-relaxed text-graphite/60">
        Vos places sont bloquées {holdMinutes} minutes, le temps de payer par mobile money. Sans paiement vérifié dans ce délai, elles sont libérées.
      </p>

      <SubmitBar seats={seats} total={seats * price} />
    </ActionForm>
  );
}
