"use client";

import { useEffect, useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { reportReview } from "@/server/actions/reviews";

/** Compte une consultation (fiche ou catégorie) une fois par session de navigation. */
export function TrackView({ kind, id }: { kind: "vehicle" | "category"; id: string }) {
  useEffect(() => {
    const k = `st_seen_${kind}_${id}`;
    try {
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
    } catch {}
    const body = JSON.stringify({ kind, id });
    if (!navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" })))
      void fetch("/api/track", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  }, [kind, id]);
  return null;
}

export function ReportReviewButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-ink">
        <Flag className="size-3" /> Signaler
      </button>
    );
  return (
    <form
      className="mt-2 flex flex-col gap-2 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const fd = new FormData();
          fd.set("id", id);
          fd.set("reason", reason);
          const res = await reportReview(fd);
          (res.ok ? toast.success : toast.error)(res.message);
          if (res.ok) setOpen(false);
        });
      }}
    >
      <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Motif du signalement" aria-label="Motif du signalement" className="h-9 flex-1 rounded-lg border border-input px-3 text-sm" />
      <button type="submit" disabled={pending} className="h-9 rounded-lg bg-ink px-3 text-xs font-semibold text-gold-light disabled:opacity-60">
        Envoyer
      </button>
      <button type="button" onClick={() => setOpen(false)} className="h-9 px-2 text-xs text-muted-foreground">
        Annuler
      </button>
    </form>
  );
}
