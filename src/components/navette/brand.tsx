import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Marque de l'application : pictogramme SEN TRAJET et nom « Navette ». */
export function AppMark({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <Link href="/navette" className={cn("flex items-center gap-2.5", className)} aria-label="SEN TRAJET Navette — accueil">
      <Image src="/navette/icons/icon-192.png" alt="" width={36} height={36} className="size-9 rounded-xl" priority />
      <span className="leading-none">
        <span className={cn("block text-[0.65rem] font-semibold tracking-[0.18em]", tone === "dark" ? "text-white/60" : "text-graphite/55")}>SEN TRAJET</span>
        <span className={cn("mt-0.5 block text-base font-extrabold", tone === "dark" ? "text-white" : "text-ink")}>Navette</span>
      </span>
    </Link>
  );
}

export function TestBanner({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="bg-gold-light/90 px-4 py-1.5 text-center text-xs font-medium text-ink">{text}</div>;
}
