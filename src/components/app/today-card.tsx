import Link from "next/link";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Task } from "@/server/queries/today";

const DOT = { danger: "bg-red-500", warning: "bg-amber-500", info: "bg-sky-500" } as const;

export function TodayCard({ tasks }: { tasks: Task[] }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-white" aria-labelledby="today-title">
      <h2 id="today-title" className="border-b border-border px-4 py-3.5 text-sm font-semibold md:px-5">
        À faire aujourd&apos;hui
      </h2>
      {tasks.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-5 text-sm text-muted-foreground md:px-5">
          <CheckCircle2 className="size-5 text-emerald-600" /> Aucune action en attente.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {tasks.map((t) => (
            <li key={t.key}>
              <Link href={t.href} className="flex items-center gap-3 px-4 py-3 hover:bg-accent/40 active:bg-accent/60 md:px-5">
                <span className={cn("size-2 shrink-0 rounded-full", DOT[t.tone])} aria-hidden />
                <span className="min-w-6 shrink-0 text-lg font-semibold tabular-nums">{t.count}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{t.label}</span>
                  {t.detail && <span className="block text-xs text-muted-foreground">{t.detail}</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
