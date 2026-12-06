"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { FormField, useFormState } from "@/components/forms";
import { QuickCreate } from "@/components/app/quick-create";
import { cn } from "@/lib/utils";
import { customerOption, searchCustomers, type CustomerOption } from "@/server/actions/customer-picker";
import type { ActionState } from "@/lib/action-state";

function StatusTag({ status }: { status: string }) {
  return <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold", status === "client" ? "bg-emerald-100 text-emerald-800" : "bg-gold/15 text-[#8a6d12]")}>{status === "client" ? "Client" : "Prospect"}</span>;
}

/**
 * Sélecteur de client unique de la plateforme : cherche dans toutes les fiches (prospects, contacts importés,
 * clients) par nom, société, e-mail ou téléphone, et permet de créer la fiche manquante sur place.
 */
export function CustomerField({
  name = "customerId",
  label,
  required,
  hint,
  placeholder = "Nom, société, téléphone ou e-mail…",
  defaultValue,
  className,
  create = true,
  state,
  onChange,
}: {
  name?: string;
  label: string;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  defaultValue?: string | null;
  className?: string;
  create?: boolean;
  state?: ActionState;
  onChange?: (option: CustomerOption | null) => void;
}) {
  state = useFormState(state);
  const initialId = (state?.values?.[name] as string | undefined) || defaultValue || "";
  const [selected, setSelected] = useState<CustomerOption | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(!!initialId);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CustomerOption[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const uid = useId();
  const fid = `${name}-${uid}`;
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const error = state?.errors?.[name];

  useEffect(() => {
    let alive = true;
    if (!initialId) return;
    customerOption(initialId)
      .then((o) => alive && setSelected(o))
      .finally(() => alive && setLoadingInitial(false));
    return () => {
      alive = false;
    };
  }, [initialId]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(() => {
      setBusy(true);
      searchCustomers(query)
        .then((r) => {
          if (!alive) return;
          setResults(r);
          setActive(0);
        })
        .catch(() => alive && setResults([]))
        .finally(() => alive && setBusy(false));
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const choose = (o: CustomerOption | null) => {
    setSelected(o);
    setOpen(false);
    setQuery("");
    onChange?.(o);
    if (!o) setTimeout(() => input.current?.focus(), 0);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Escape") setOpen(false);
  };

  return (
    <FormField label={label} name={name} htmlFor={fid} error={error} hint={hint} required={required} className={cn("min-w-0", className)}>
      <div ref={box} className="relative min-w-0">
        <input type="hidden" name={name} value={selected?.value ?? ""} />
        {selected ? (
          <div className="flex min-h-11 items-center gap-2 rounded-lg border border-input bg-white px-3 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.95rem] font-medium">{selected.label}</p>
              {selected.detail && <p className="truncate text-xs text-muted-foreground">{selected.detail}</p>}
            </div>
            <StatusTag status={selected.status} />
            <button type="button" onClick={() => choose(null)} className="rounded-md p-1 text-muted-foreground hover:bg-mist hover:text-ink" aria-label="Changer de client">
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={input}
              id={fid}
              type="search"
              autoComplete="off"
              role="combobox"
              aria-expanded={open}
              aria-controls={`${fid}-list`}
              aria-invalid={!!error || undefined}
              disabled={loadingInitial}
              value={query}
              placeholder={loadingInitial ? "Chargement…" : placeholder}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={onKey}
              className="h-11 w-full rounded-lg border border-input bg-white pr-9 pl-9 text-[0.95rem] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            />
            {(busy || loadingInitial) && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          </div>
        )}
        {open && !selected && (
          <ul id={`${fid}-list`} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-border bg-white py-1 shadow-lg">
            {!query && results.length > 0 && <li className="px-3 py-1 text-[0.7rem] font-semibold tracking-wide text-muted-foreground uppercase">Fiches récentes</li>}
            {results.map((o, i) => (
              <li key={o.value} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o)}
                  className={cn("flex w-full items-center gap-2 px-3 py-2 text-left text-sm", i === active && "bg-mist")}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{o.label}</span>
                    {o.detail && <span className="block truncate text-xs text-muted-foreground">{o.detail}</span>}
                  </span>
                  <StatusTag status={o.status} />
                </button>
              </li>
            ))}
            {!busy && query && results.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Aucune fiche ne correspond{create ? " : créez-la avec « Nouveau client »." : "."}</li>}
          </ul>
        )}
      </div>
      {create && (
        <div className="mt-1 flex justify-end">
          <QuickCreate
            kind="client"
            onCreated={(o) => {
              choose({ value: o.value, label: o.label, detail: "", status: "prospect" });
              customerOption(o.value).then((full) => full && choose(full));
            }}
          />
        </div>
      )}
    </FormField>
  );
}
