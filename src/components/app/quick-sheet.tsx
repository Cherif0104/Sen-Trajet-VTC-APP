"use client";

import Link from "next/link";
import { Search, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { QUICK_GROUPS, type QuickAction } from "./quick-actions";
import { quickIcon } from "./quick-icons";

/** Panneau « Accès rapide » du bouton central de la barre mobile : saisir, créer, suivre, rechercher. */
export function QuickSheet({ open, onOpenChange, actions, search }: { open: boolean; onOpenChange: (o: boolean) => void; actions: QuickAction[]; search?: boolean }) {
  const groups = QUICK_GROUPS.map((g) => ({ g, items: actions.filter((a) => (a.group ?? "Créer") === g) })).filter((x) => x.items.length);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} className="max-h-[85svh] gap-0 overflow-y-auto rounded-t-3xl px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-border" aria-hidden />
        <div className="mb-3 flex items-center justify-between">
          <SheetTitle className="font-display text-xl font-semibold">Accès rapide</SheetTitle>
          <button type="button" onClick={() => onOpenChange(false)} className="inline-flex size-9 items-center justify-center rounded-full hover:bg-mist" aria-label="Fermer">
            <X className="size-5" />
          </button>
        </div>
        {search && (
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
            }}
            className="mb-4 flex w-full items-center gap-2 rounded-xl border border-border bg-mist/60 px-3 py-3 text-left text-sm text-muted-foreground"
          >
            <Search className="size-4" /> Rechercher un client, un devis, une facture…
          </button>
        )}
        <div className="space-y-4">
          {groups.map(({ g, items }) => (
            <section key={g}>
              <h3 className="mb-2 text-[0.7rem] font-semibold tracking-[0.18em] text-muted-foreground uppercase">{g}</h3>
              <ul className={cn("grid gap-2", g === "Saisir" && items.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
                {items.map((a) => {
                  const Icon = quickIcon(a.icon);
                  return (
                    <li key={a.href}>
                      <Link
                        href={a.href}
                        onClick={() => onOpenChange(false)}
                        className={cn(
                          "relative flex h-full min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-white px-1 py-2.5 text-center text-xs leading-tight font-medium active:scale-[0.97]",
                          g === "Saisir" && "border-gold/40 bg-gold/5",
                        )}
                      >
                        <Icon className="size-5 text-gold" />
                        {a.label}
                        {a.badge ? <span className="absolute top-1.5 right-1.5 min-w-5 rounded-full bg-ink px-1.5 py-0.5 text-[0.65rem] leading-none font-bold text-gold-light">{a.badge > 99 ? "99+" : a.badge}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
