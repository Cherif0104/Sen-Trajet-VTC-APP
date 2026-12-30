"use client";

import Link from "next/link";
import { WifiOff } from "lucide-react";

export default function NavetteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center px-6 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-gold/15 text-gold-deep">
        <WifiOff className="size-7" />
      </span>
      <h1 className="mt-5 text-xl font-bold">Impossible de charger cet écran</h1>
      <p className="mt-2 max-w-xs text-sm text-graphite/60">Vérifiez votre connexion puis réessayez. Vos réservations ne sont pas affectées.</p>
      <button type="button" onClick={reset} className="mt-6 h-12 w-full max-w-xs rounded-2xl bg-ink font-semibold text-white">
        Réessayer
      </button>
      <Link href="/navette" className="mt-3 text-sm font-semibold text-gold-deep">
        Retour à l&apos;accueil
      </Link>
    </div>
  );
}
