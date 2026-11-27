import Link from "next/link";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { toneOf, type Tone } from "@/lib/domain";

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-6 space-y-3">
      {back && (
        <Link href={back.href} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
          <ChevronLeft className="size-4" /> {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
          {description && <div className="text-sm text-muted-foreground">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

const TONES: Record<Tone, string> = {
  gold: "bg-gold/15 text-[#8a6519] ring-gold/30",
  muted: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  info: "bg-sky-50 text-sky-700 ring-sky-200",
  warning: "bg-amber-50 text-amber-700 ring-amber-200",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  danger: "bg-red-50 text-red-700 ring-red-200",
};

export function Badge({ tone = "muted", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function StatusBadge({ list, value }: { list: readonly { value: string; label: string; tone: string }[]; value: string }) {
  const item = list.find((o) => o.value === value);
  return <Badge tone={toneOf(list, value)}>{item?.label ?? value}</Badge>;
}

export function Card({ children, className, title, actions }: { children: React.ReactNode; className?: string; title?: string; actions?: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-border bg-white", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border px-4 py-3.5 md:px-5">
          {title && <h2 className="text-sm font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      <div className="p-4 md:p-5">{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint, href, icon }: { label: string; value: React.ReactNode; hint?: string; href?: string; icon?: React.ReactNode }) {
  const inner = (
    <div className="flex h-full min-w-0 flex-col gap-1.5 rounded-2xl border border-border bg-white p-3.5 transition-colors hover:border-gold/60 md:gap-2 md:p-5">
      <div className="flex items-start justify-between gap-2 text-xs text-muted-foreground md:text-sm">
        <span className="line-clamp-2">{label}</span>
        <span className="hidden shrink-0 sm:block">{icon}</span>
      </div>
      <p className="text-lg font-semibold tracking-tight break-words md:text-3xl">{value}</p>
      {hint && <p className="line-clamp-2 text-[11px] text-muted-foreground md:text-xs">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-white px-6 py-14 text-center">
      <Inbox className="size-8 text-gold" />
      <p className="font-semibold">{title}</p>
      {text && <p className="max-w-md text-sm text-muted-foreground">{text}</p>}
      {action}
    </div>
  );
}

export function KeyValues({ items, className }: { items: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {items
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-sm font-medium break-words">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

export function DataTable({
  columns,
  rows,
  empty,
}: {
  /** `mobile: false` masque la colonne dans les cartes affichées sur téléphone. */
  columns: { key: string; label: string; className?: string; mobile?: boolean }[];
  rows: { key: string; href?: string; cells: Record<string, React.ReactNode> }[];
  empty?: React.ReactNode;
}) {
  if (rows.length === 0) return <>{empty ?? <EmptyState title="Aucun élément" />}</>;
  const [first, ...rest] = columns;
  const shown = rest.filter((c) => c.mobile !== false);
  const filled = (v: React.ReactNode) => v !== null && v !== undefined && v !== "" && v !== false;
  return (
    <>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-white md:hidden">
        {rows.map((r) => (
          <li key={r.key} className={cn("relative p-4", r.href && "active:bg-accent/40")}>
            <div className="min-w-0 text-sm font-medium">
              {r.href ? (
                <Link href={r.href} className="after:absolute after:inset-0">
                  {r.cells[first.key]}
                </Link>
              ) : (
                r.cells[first.key]
              )}
            </div>
            {shown.some((c) => filled(r.cells[c.key])) && (
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {shown.map((c) =>
                  !filled(r.cells[c.key]) ? null : c.label ? (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-[11px] text-muted-foreground">{c.label}</dt>
                      <dd className="break-words">{r.cells[c.key]}</dd>
                    </div>
                  ) : (
                    <div key={c.key} className="relative z-10 col-span-2">
                      {r.cells[c.key]}
                    </div>
                  ),
                )}
              </dl>
            )}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-hidden rounded-2xl border border-border bg-white md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-mist/70 text-left text-xs text-muted-foreground">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={cn("px-4 py-3 font-medium", c.className)}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.key} className={cn("align-middle", r.href && "relative cursor-pointer hover:bg-accent/40")}>
                  {columns.map((c, i) => (
                    <td key={c.key} className={cn("px-4 py-3", c.className)}>
                      {i === 0 && r.href ? (
                        <Link href={r.href} className="font-medium after:absolute after:inset-0 hover:text-gold">
                          {r.cells[c.key]}
                        </Link>
                      ) : (
                        r.cells[c.key]
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export { FilterBar, FilterSelect } from "./filter-bar";

export function Pagination({ page, pageCount, makeHref }: { page: number; pageCount: number; makeHref: (p: number) => string }) {
  if (pageCount <= 1) return null;
  return (
    <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pagination">
      <span className="text-muted-foreground">
        Page {page} sur {pageCount}
      </span>
      <div className="flex gap-2">
        {page > 1 && (
          <Link href={makeHref(page - 1)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-white px-3 hover:border-ink">
            <ChevronLeft className="size-4" /> Précédent
          </Link>
        )}
        {page < pageCount && (
          <Link href={makeHref(page + 1)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-white px-3 hover:border-ink">
            Suivant <ChevronRight className="size-4" />
          </Link>
        )}
      </div>
    </nav>
  );
}

export function Timeline({ items }: { items: { id: string; title: React.ReactNode; meta: string; note?: string | null }[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Aucun historique.</p>;
  return (
    <ol className="relative space-y-5 border-l border-border pl-5">
      {items.map((it) => (
        <li key={it.id} className="relative">
          <span className="absolute top-1 -left-[1.6rem] size-3 rounded-full border-2 border-white bg-gold ring-1 ring-gold/40" />
          <p className="text-sm font-medium">{it.title}</p>
          <p className="text-xs text-muted-foreground">{it.meta}</p>
          {it.note && <p className="mt-1 text-sm text-graphite/80">{it.note}</p>}
        </li>
      ))}
    </ol>
  );
}
