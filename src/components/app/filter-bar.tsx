"use client";

import { Children, useRef, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/** Recherche et filtres de liste. Sur téléphone, les filtres se replient derrière un bouton ; un choix filtre aussitôt. */
export function FilterBar({ action, q, placeholder = "Rechercher…", children }: { action: string; q?: string; placeholder?: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const count = Children.count(children);
  return (
    <form
      ref={ref}
      action={action}
      className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap"
      onChange={(e) => {
        if ((e.target as HTMLElement).tagName === "SELECT") ref.current?.requestSubmit();
      }}
    >
      <div className="flex flex-1 gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Rechercher</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            type="search"
            enterKeyHint="search"
            defaultValue={q}
            placeholder={placeholder}
            className="h-11 w-full rounded-lg border border-input bg-white pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:h-10 sm:text-sm"
          />
        </label>
        {count > 0 && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className={cn("flex h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium sm:hidden", open ? "border-ink bg-ink text-gold-light" : "border-input bg-white")}
          >
            <SlidersHorizontal className="size-4" /> Filtres
          </button>
        )}
      </div>
      {count > 0 && <div className={cn("flex-col gap-2 sm:flex sm:flex-row sm:flex-wrap [&>select]:h-11 sm:[&>select]:h-10", open ? "flex" : "hidden")}>{children}</div>}
      <button type="submit" className={cn("h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-gold-light hover:bg-graphite sm:block sm:h-10", open ? "block" : "hidden")}>
        Filtrer
      </button>
    </form>
  );
}

export function FilterSelect({ name, value, options, placeholder }: { name: string; value?: string; options: readonly { value: string; label: string }[]; placeholder: string }) {
  return (
    <select name={name} defaultValue={value ?? ""} className={cn("h-10 rounded-lg border bg-white px-3 text-sm", value ? "border-gold font-medium" : "border-input")}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
