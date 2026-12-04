"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { SearchHit } from "@/app/api/search/route";

type Page = { href: string; label: string };

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function GlobalSearch({ pages, actions = [] }: { pages: Page[]; actions?: { href: string; label: string; hint?: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      setFailed(false);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        setHits(((await res.json()) as { hits: SearchHit[] }).hits);
        setActive(0);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setFailed(true);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [term]);

  const createHits: SearchHit[] = actions
    .filter((a) => !term || norm(`créer ${a.label} nouveau nouvelle ${a.hint ?? ""}`).includes(norm(term)))
    .slice(0, term ? 4 : 6)
    .map((a) => ({ group: "Créer", title: a.label, subtitle: a.hint, href: a.href }));
  const pageHits: SearchHit[] = term
    ? pages.filter((p) => norm(p.label).includes(norm(term))).slice(0, 5).map((p) => ({ group: "Aller à", title: p.label, href: p.href }))
    : pages.slice(0, 6).map((p) => ({ group: "Aller à", title: p.label, href: p.href }));
  const results = [...createHits, ...pageHits, ...(term.length >= 2 ? hits : [])];

  const go = (hit: SearchHit) => {
    setOpen(false);
    setQ("");
    setHits([]);
    router.push(hit.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(results.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      go(results[active]);
    }
  };

  let lastGroup = "";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-mist md:h-10 md:w-72 md:justify-start md:gap-2 md:rounded-lg md:border md:border-border md:bg-white md:px-3 md:text-sm"
        aria-label="Rechercher"
      >
        <Search className="size-5 md:size-4" />
        <span className="hidden flex-1 truncate text-left md:inline">Rechercher un dossier…</span>
        <kbd className="hidden rounded border border-border bg-mist px-1.5 text-[0.65rem] font-medium md:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="top-3 max-h-[calc(100svh-1.5rem)] translate-y-0 gap-0 overflow-hidden p-0 sm:top-[12vh] sm:max-w-xl">
          <DialogTitle className="sr-only">Recherche globale</DialogTitle>
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Nom, téléphone, n° de devis ou de facture, plaque…"
              className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
              aria-label="Rechercher"
            />
            {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
            <button type="button" onClick={() => setOpen(false)} className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-mist">
              Fermer
            </button>
          </div>
          <ul ref={listRef} className="max-h-[min(65svh,28rem)] overflow-y-auto p-2" role="listbox" aria-label="Résultats">
            {results.map((hit, i) => {
              const header = hit.group !== lastGroup ? hit.group : null;
              lastGroup = hit.group;
              return (
                <li key={`${hit.href}-${i}`} role="option" aria-selected={i === active}>
                  {header && <p className="px-2 pt-2 pb-1 text-[0.65rem] font-semibold tracking-[0.15em] text-muted-foreground uppercase">{header}</p>}
                  <button
                    type="button"
                    data-index={i}
                    onClick={() => go(hit)}
                    onMouseMove={() => setActive(i)}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left", i === active && "bg-mist")}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{hit.title}</span>
                      {hit.subtitle && <span className="block truncate text-xs text-muted-foreground">{hit.subtitle}</span>}
                    </span>
                    <ArrowRight className={cn("size-4 shrink-0 text-muted-foreground", i !== active && "opacity-0")} />
                  </button>
                </li>
              );
            })}
            {term.length >= 2 && !loading && !failed && hits.length === 0 && (
              <li className="px-2 py-6 text-center text-sm text-muted-foreground">Aucun dossier ne correspond à « {term} ».</li>
            )}
            {failed && <li className="px-2 py-6 text-center text-sm text-red-600">La recherche n&apos;a pas abouti. Réessayez.</li>}
            {term.length < 2 && <li className="px-2 pt-3 pb-1 text-xs text-muted-foreground">Tapez au moins 2 caractères pour chercher dans les dossiers.</li>}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
