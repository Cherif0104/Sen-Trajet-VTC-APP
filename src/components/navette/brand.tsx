import Link from "next/link";
import { BusFront } from "lucide-react";
import { NAVETTE_BRAND } from "@/lib/navette";
import { cn } from "@/lib/utils";

/** Marque SEN TRAJET NAVETTE : palette SEN TRAJET (noir, or), identité propre par le nom et le pictogramme. */
export function NavetteWordmark({ className, href = "/navette" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5", className)} aria-label={`${NAVETTE_BRAND.name} — accueil`}>
      <span className="grid size-9 place-items-center rounded-xl bg-gold text-ink">
        <BusFront className="size-5" />
      </span>
      <span className="leading-tight">
        <span className="block text-[0.95rem] font-extrabold tracking-wide text-white">
          SEN TRAJET <span className="text-gold">NAVETTE</span>
        </span>
        <span className="block text-[0.7rem] text-white/60">{NAVETTE_BRAND.service}</span>
      </span>
    </Link>
  );
}

export function TestBanner({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="bg-gold-light/90 px-4 py-1.5 text-center text-xs font-medium text-ink">{text}</div>;
}
