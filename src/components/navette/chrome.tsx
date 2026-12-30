"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, House, Ticket, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/navette", label: "Accueil", icon: House, match: (p: string) => p === "/navette" },
  { href: "/navette/mes-billets", label: "Mes billets", icon: Ticket, match: (p: string) => p.startsWith("/navette/mes-billets") },
  { href: "/navette/compte", label: "Compte", icon: UserRound, match: (p: string) => p.startsWith("/navette/compte") },
];

/** Écrans de parcours (réservation, connexion) : ils ont leur propre bouton d'action en bas. */
const FLOW = ["/navette/reserver", "/navette/connexion", "/navette/inscription"];

export function hasTabBar(pathname: string) {
  return !FLOW.some((p) => pathname.startsWith(p));
}

export function TabBar() {
  const pathname = usePathname();
  if (!hasTabBar(pathname)) return null;
  return (
    <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-40 border-t border-black/5 bg-white/95 pb-safe backdrop-blur">
      <div className="mx-auto grid max-w-lg grid-cols-3">
        {TABS.map((t) => {
          const active = t.match(pathname);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn("flex flex-col items-center gap-0.5 pt-2.5 pb-2 text-[0.7rem] font-medium", active ? "text-ink" : "text-graphite/45")}
            >
              <span className={cn("grid h-7 w-12 place-items-center rounded-full transition", active && "bg-gold/15")}>
                <t.icon className={cn("size-[1.35rem]", active && "text-gold-deep")} strokeWidth={active ? 2.25 : 1.75} />
              </span>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Barre de titre d'un écran, avec retour. */
export function TopBar({ title, back, action, tone = "light" }: { title?: string; back?: string | true; action?: React.ReactNode; tone?: "light" | "dark" }) {
  const router = useRouter();
  const dark = tone === "dark";
  const btn = cn("grid size-10 place-items-center rounded-full", dark ? "bg-white/10 text-white" : "bg-white text-ink ring-1 ring-black/5");
  return (
    <div className="flex h-14 items-center gap-3">
      {back &&
        (back === true ? (
          <button type="button" onClick={() => router.back()} className={btn} aria-label="Retour">
            <ChevronLeft className="size-5" />
          </button>
        ) : (
          <Link href={back} className={btn} aria-label="Retour">
            <ChevronLeft className="size-5" />
          </Link>
        ))}
      {title && <h1 className={cn("min-w-0 flex-1 truncate text-lg font-bold", dark ? "text-white" : "text-ink")}>{title}</h1>}
      {!title && <span className="flex-1" />}
      {action}
    </div>
  );
}
