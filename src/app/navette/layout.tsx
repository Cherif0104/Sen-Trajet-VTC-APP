import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { CalendarClock, LogIn, LogOut, Ticket } from "lucide-react";
import { NavetteWordmark, TestBanner } from "@/components/navette/brand";
import { ServiceWorker } from "@/components/navette/service-worker";
import { getCurrentUser } from "@/server/auth";
import { navetteLogout } from "@/server/actions/navette";
import { testEnvironmentNotice } from "@/server/navette/common";
import { NAVETTE_BRAND } from "@/lib/navette";

export const metadata: Metadata = {
  title: { default: `${NAVETTE_BRAND.name} — ${NAVETTE_BRAND.service}`, template: `%s · ${NAVETTE_BRAND.name}` },
  description: "Réservez votre place dans la navette Thiès ↔ Dakar : départs du jour, places restantes, billet électronique avec QR code.",
  applicationName: NAVETTE_BRAND.name,
  manifest: "/navette/manifest.webmanifest",
  appleWebApp: { capable: true, title: "SEN TRAJET NAVETTE", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#080808" };

export default async function NavetteLayout({ children }: LayoutProps<"/navette">) {
  const user = await getCurrentUser();
  const traveller = user?.role === "client" ? user : null;
  return (
    <div className="flex min-h-dvh flex-col bg-mist">
      <TestBanner text={testEnvironmentNotice()} />
      <header className="sticky top-0 z-30 bg-ink">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4">
          <NavetteWordmark />
          <nav className="hidden items-center gap-1 text-sm sm:flex">
            <Link href="/navette" className="rounded-lg px-3 py-2 text-white/80 hover:text-white">
              Départs
            </Link>
            {traveller ? (
              <>
                <Link href="/navette/mes-billets" className="rounded-lg px-3 py-2 text-white/80 hover:text-white">
                  Mes billets
                </Link>
                <form action={navetteLogout}>
                  <button className="rounded-lg px-3 py-2 text-white/60 hover:text-white">Déconnexion</button>
                </form>
              </>
            ) : (
              <Link href="/navette/connexion" className="rounded-lg bg-gold px-3.5 py-2 font-semibold text-ink hover:bg-gold-light">
                Se connecter
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-5 pb-28 sm:pb-12">{children}</main>
      <footer className="hidden border-t border-border bg-white py-6 text-center text-xs text-muted-foreground sm:block">
        {NAVETTE_BRAND.name} · {NAVETTE_BRAND.tagline}
      </footer>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-ink pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Navigation navette">
        <div className="grid grid-cols-3">
          <Link href="/navette" className="flex flex-col items-center gap-1 py-2.5 text-[0.7rem] text-white/80">
            <CalendarClock className="size-5 text-gold" /> Départs
          </Link>
          <Link href="/navette/mes-billets" className="flex flex-col items-center gap-1 py-2.5 text-[0.7rem] text-white/80">
            <Ticket className="size-5 text-gold" /> Mes billets
          </Link>
          {traveller ? (
            <form action={navetteLogout} className="contents">
              <button className="flex flex-col items-center gap-1 py-2.5 text-[0.7rem] text-white/80">
                <LogOut className="size-5 text-gold" /> Déconnexion
              </button>
            </form>
          ) : (
            <Link href="/navette/connexion" className="flex flex-col items-center gap-1 py-2.5 text-[0.7rem] text-white/80">
              <LogIn className="size-5 text-gold" /> Connexion
            </Link>
          )}
        </div>
      </nav>
      <ServiceWorker />
    </div>
  );
}
