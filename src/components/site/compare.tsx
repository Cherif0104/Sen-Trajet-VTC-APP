"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { GitCompareArrows, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const KEY = "st_compare";
const MAX = 4;
const EVENT = "st-compare";

type Item = { slug: string; label: string };

let cache: { raw: string | null; items: Item[] } = { raw: null, items: [] };
function read(): Item[] {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
  if (raw === cache.raw) return cache.items;
  let items: Item[] = [];
  try {
    const parsed = JSON.parse(raw ?? "[]");
    if (Array.isArray(parsed)) items = parsed.filter((x) => x && typeof x.slug === "string" && typeof x.label === "string").slice(0, MAX);
  } catch {}
  cache = { raw, items };
  return items;
}
const EMPTY: Item[] = [];
function write(items: Item[]) {
  window.localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX)));
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
export const useCompare = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export const compareHref = (items: { slug: string }[]) => `/vehicules/comparer?v=${items.map((i) => encodeURIComponent(i.slug)).join(",")}`;

export function CompareToggle({ slug, label, className }: { slug: string; label: string; className?: string }) {
  const items = useCompare();
  const active = items.some((i) => i.slug === slug);
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (active) return write(items.filter((i) => i.slug !== slug));
        if (items.length >= MAX) return toast.error(`Comparez jusqu'à ${MAX} véhicules. Retirez-en un pour ajouter celui-ci.`);
        write([...items, { slug, label }]);
      }}
      className={cn(
        "relative z-10 inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
        active ? "border-gold bg-gold text-ink" : "border-border bg-white text-graphite hover:border-ink",
        className,
      )}
    >
      <GitCompareArrows className="size-3.5" />
      {active ? "Dans le comparateur" : "Comparer"}
    </button>
  );
}

export function CompareBar() {
  const items = useCompare();
  const pathname = usePathname();
  if (items.length === 0 || pathname.startsWith("/vehicules/comparer")) return null;
  return (
    <div className="fixed right-[4.75rem] bottom-3 left-3 z-40 rounded-2xl md:right-auto md:bottom-5 md:left-1/2 md:w-[min(48rem,calc(100%-12rem))] md:-translate-x-1/2 border border-gold/40 bg-ink p-3 text-white shadow-2xl">
      <div className="flex items-center gap-3">
        <GitCompareArrows className="hidden size-5 shrink-0 text-gold sm:block" />
        <ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {items.map((i) => (
            <li key={i.slug} className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 py-1 pr-1 pl-3 text-xs">
              {i.label}
              <button type="button" onClick={() => write(items.filter((x) => x.slug !== i.slug))} className="rounded-full p-1 hover:bg-white/20" aria-label={`Retirer ${i.label}`}>
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
        {items.length >= 2 ? (
          <Link href={compareHref(items)} className="shrink-0 rounded-full bg-gold px-4 py-2 text-sm font-semibold text-ink hover:bg-gold-light">
            Comparer ({items.length})
          </Link>
        ) : (
          <span className="shrink-0 text-xs text-white/70">Ajoutez un 2e véhicule</span>
        )}
      </div>
    </div>
  );
}

export function ClearCompare() {
  return (
    <button type="button" onClick={() => write([])} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
      Vider le comparateur
    </button>
  );
}

/** Sans paramètre dans l'adresse, reprend la sélection mémorisée sur cet appareil. */
export function CompareRestore() {
  const items = useCompare();
  const router = useRouter();
  useEffect(() => {
    if (items.length) router.replace(compareHref(items));
  }, [items, router]);
  return null;
}

/** Retire un véhicule de la sélection et de la page affichée. */
export function CompareRemove({ slug, others }: { slug: string; others: string[] }) {
  const items = useCompare();
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        write(items.filter((i) => i.slug !== slug));
        router.replace(others.length ? compareHref(others.map((s) => ({ slug: s }))) : "/vehicules/comparer?vide=1");
      }}
      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
    >
      <X className="size-3" /> Retirer
    </button>
  );
}
