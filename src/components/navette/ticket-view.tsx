"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Maximize2, X } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { BottomSheet } from "./bottom-sheet";
import { cancelMyBooking } from "@/server/actions/navette";
import { cn } from "@/lib/utils";

export type TicketQr = { id: string; code: string; seat: number; svg: string };
export type TicketMeta = { time: string; day: string; from: string; to: string; board: string; alight: string; passenger: string; reference: string };

type WakeLock = { release: () => Promise<void> };

/** Garde l'écran allumé tant que le billet est affiché (si le navigateur le permet). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let lock: WakeLock | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLock> } };
    nav.wakeLock
      ?.request("screen")
      .then((l) => {
        lock = l;
      })
      .catch(() => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, [active]);
}

function Qr({ svg, className }: { svg: string; className?: string }) {
  return <div className={cn("[&_svg]:h-auto [&_svg]:w-full", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function Tickets({ tickets, meta }: { tickets: TicketQr[]; meta: TicketMeta }) {
  const [open, setOpen] = useState<number | null>(null);
  useWakeLock(open !== null);
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <ul className="space-y-3">
        {tickets.map((t, i) => (
          <li key={t.id} className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/5">
            <button type="button" onClick={() => setOpen(i)} className="flex w-full flex-col items-center px-5 pt-5 pb-4" aria-label={`Afficher le billet place ${t.seat} en plein écran`}>
              <Qr svg={t.svg} className="w-48" />
              <p className="mt-3 font-mono text-xl font-bold tracking-[0.2em]">{t.code}</p>
              <p className="text-xs text-graphite/60">
                Place {t.seat} · {meta.passenger}
              </p>
            </button>
            <div className="flex items-center justify-center gap-1.5 border-t border-dashed border-black/10 py-3 text-sm font-semibold text-gold-deep">
              <Maximize2 className="size-4" /> Toucher pour agrandir
            </div>
          </li>
        ))}
      </ul>

      {open !== null && (
        <div role="dialog" aria-modal="true" aria-label="Billet en plein écran" className="fixed inset-0 z-[70] flex flex-col bg-ink pt-safe pb-safe text-white">
          <div className="flex items-center justify-between px-5 py-3">
            <p className="text-sm font-semibold">
              Billet {open + 1}/{tickets.length}
            </p>
            <button type="button" onClick={() => setOpen(null)} className="grid size-10 place-items-center rounded-full bg-white/10" aria-label="Fermer">
              <X className="size-5" />
            </button>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center px-6">
            <div className="w-full max-w-sm rounded-[2rem] bg-white p-6 text-ink">
              <div className="flex items-baseline justify-between">
                <p className="text-3xl font-extrabold tabular-nums">{meta.time}</p>
                <p className="text-sm font-semibold first-letter:uppercase">{meta.day}</p>
              </div>
              <p className="mt-0.5 text-sm font-medium text-gold-deep">
                {meta.from} → {meta.to}
              </p>
              <Qr svg={tickets[open].svg} className="mx-auto mt-5 w-full max-w-[18rem]" />
              <p className="mt-4 text-center font-mono text-2xl font-bold tracking-[0.25em]">{tickets[open].code}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-dashed border-black/15 pt-4 text-xs">
                <div>
                  <p className="text-graphite/55">Montée</p>
                  <p className="font-semibold">{meta.board}</p>
                </div>
                <div>
                  <p className="text-graphite/55">Descente</p>
                  <p className="font-semibold">{meta.alight}</p>
                </div>
                <div>
                  <p className="text-graphite/55">Voyageur</p>
                  <p className="font-semibold">{meta.passenger}</p>
                </div>
                <div>
                  <p className="text-graphite/55">Place</p>
                  <p className="font-semibold">{tickets[open].seat}</p>
                </div>
              </div>
            </div>
            <p className="mt-4 max-w-xs text-center text-xs text-white/55">Augmentez la luminosité. Le billet est vérifié en ligne par le chauffeur et n&apos;est valable qu&apos;une fois.</p>
          </div>
          {tickets.length > 1 && (
            <div className="flex justify-center gap-2 px-5 pb-5">
              {tickets.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOpen(i)}
                  className={cn("h-10 rounded-full px-4 text-sm font-semibold", i === open ? "bg-gold text-ink" : "bg-white/10 text-white")}
                >
                  Place {t.seat}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function CopyReference({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard
          ?.writeText(value)
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1800);
          })
          .catch(() => {});
      }}
      className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-black/10"
    >
      {done ? <Check className="size-3.5 text-emerald-700" /> : <Copy className="size-3.5" />}
      {done ? "Copiée" : "Copier"}
    </button>
  );
}

export function CancelBooking({ bookingId }: { bookingId: string }) {
  return (
    <BottomSheet
      title="Annuler cette réservation ?"
      description="Les places sont libérées pour d'autres voyageurs."
      trigger={
        <button type="button" className="h-12 w-full rounded-2xl text-sm font-semibold text-red-700 ring-1 ring-red-200">
          Annuler la réservation
        </button>
      }
    >
      <ActionForm action={cancelMyBooking} className="space-y-3 pt-2">
        <input type="hidden" name="bookingId" value={bookingId} />
        <SubmitButton variant="destructive" className="h-12 w-full rounded-2xl text-base" pendingLabel="Annulation…">
          Oui, annuler
        </SubmitButton>
      </ActionForm>
    </BottomSheet>
  );
}
