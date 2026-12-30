"use client";

import { Info } from "lucide-react";
import { BottomSheet } from "./bottom-sheet";
import { cn } from "@/lib/utils";

export function InfoSheet({
  directionLabel,
  stops,
  policies,
}: {
  directionLabel: string;
  stops: { id: string; name: string }[];
  policies: string[];
}) {
  return (
    <BottomSheet
      title="Arrêts et conditions"
      description={directionLabel}
      trigger={
        <button type="button" className="flex items-center gap-1.5 text-sm font-semibold text-gold-deep">
          <Info className="size-4" /> Arrêts et conditions
        </button>
      }
    >
      <ol className="mt-2">
        {stops.map((s, i) => (
          <li key={s.id} className="flex gap-3">
            <span className="flex flex-col items-center">
              <span className={cn("mt-1.5 size-2.5 rounded-full", i === 0 || i === stops.length - 1 ? "bg-gold" : "bg-ink/25")} />
              {i < stops.length - 1 && <span className="w-px flex-1 bg-black/10" />}
            </span>
            <span className={cn("pb-3 text-sm", (i === 0 || i === stops.length - 1) && "font-semibold")}>{s.name}</span>
          </li>
        ))}
      </ol>
      <p className="mt-1 text-xs text-graphite/60">Les heures de passage aux arrêts seront affichées après validation de l&apos;itinéraire.</p>
      <div className="mt-5 space-y-2 rounded-2xl bg-ivory p-4 text-sm text-graphite">
        {policies.filter(Boolean).map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
    </BottomSheet>
  );
}
