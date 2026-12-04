import Image from "next/image";
import Link from "next/link";
import { Fuel, Gauge, Luggage, Star, UsersRound } from "lucide-react";
import { Reveal } from "./reveal";
import { ButtonLink } from "@/components/ui/button-link";
import { cn } from "@/lib/utils";
import { FUELS, optLabel, TRANSMISSIONS } from "@/lib/domain";
import { availabilityLabel, availabilityTone, comfortLevelLabel } from "@/lib/catalog";
import { CompareToggle } from "./compare";
import { fcfa } from "@/lib/format";
import type { PublicVehicle } from "@/server/queries/catalog";

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-3 text-xs font-semibold tracking-[0.3em] text-gold uppercase", className)}>
      <span className="h-px w-8 bg-gold" aria-hidden />
      {children}
    </p>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  intro,
  align = "left",
  tone = "dark",
}: {
  eyebrow?: string;
  title: string;
  intro?: string;
  align?: "left" | "center";
  tone?: "dark" | "light";
}) {
  return (
    <Reveal className={cn("max-w-2xl space-y-4", align === "center" && "mx-auto text-center [&_p:first-child]:justify-center")}>
      {eyebrow && <Eyebrow className={tone === "dark" ? "text-gold-deep" : undefined}>{eyebrow}</Eyebrow>}
      <h2 className={cn("font-display text-4xl leading-[1.05] font-semibold md:text-5xl", tone === "light" ? "text-white" : "text-ink")}>
        {title}
      </h2>
      {intro && <p className={cn("text-base leading-relaxed md:text-lg", tone === "light" ? "text-white/65" : "text-graphite/75")}>{intro}</p>}
    </Reveal>
  );
}

export function PageHero({
  eyebrow,
  title,
  intro,
  image,
  children,
}: {
  eyebrow?: string;
  title: string;
  intro?: string;
  image?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-ink pt-[4.25rem] text-white">
      {image && (
        <Image src={image} alt="" fill preload fetchPriority="high" sizes="100vw" className="-z-10 object-cover opacity-45" unoptimized={image.startsWith("/api/")} />
      )}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/85 to-ink/30" aria-hidden />
      <div className="container-page py-16 md:py-24">
        <Reveal className="max-w-3xl space-y-5">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h1 className="font-display text-4xl leading-[1.04] font-semibold md:text-6xl">{title}</h1>
          {intro && <p className="max-w-2xl text-base leading-relaxed text-white/70 md:text-lg">{intro}</p>}
          {children}
        </Reveal>
      </div>
    </section>
  );
}

type PriceFields = Pick<PublicVehicle, "priceDay" | "priceHour" | "priceTrip" | "showPrices">;

/** Formule mise en avant sur les cartes : journée, sinon heure, sinon forfait trajet. */
export function PriceTag({ v, className }: { v: PriceFields; className?: string }) {
  const best = !v.showPrices ? null : v.priceDay ? { amount: v.priceDay, unit: "/ jour" } : v.priceHour ? { amount: v.priceHour, unit: "/ heure" } : v.priceTrip ? { amount: v.priceTrip, unit: "le trajet" } : null;
  if (best) {
    return (
      <p className={className}>
        <span className="text-xs text-muted-foreground">À partir de </span>
        <span className="font-semibold text-ink">{fcfa(best.amount)}</span>
        <span className="text-xs text-muted-foreground"> {best.unit}</span>
      </p>
    );
  }
  return <p className={cn("text-sm font-semibold text-gold-deep", className)}>Tarif sur devis</p>;
}

const TONES: Record<string, string> = {
  success: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  info: "bg-sky-50 text-sky-800 ring-sky-600/20",
  warning: "bg-amber-50 text-amber-800 ring-amber-600/20",
  danger: "bg-red-50 text-red-700 ring-red-600/20",
  muted: "bg-mist text-graphite ring-border",
};

export function AvailabilityBadge({ value, className }: { value: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-semibold ring-1 ring-inset", TONES[availabilityTone(value)], className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {availabilityLabel(value)}
    </span>
  );
}

/** Note réelle (avis publiés) ou « Nouveau véhicule » : jamais de note inventée. */
export function RatingBadge({ avg, count, className }: { avg: number | null; count: number; className?: string }) {
  if (!count || avg === null) return <span className={cn("text-xs font-medium text-gold-deep", className)}>Nouveau véhicule</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", className)}>
      <Star className="size-3.5 fill-gold text-gold" aria-hidden />
      <strong className="text-ink">{avg.toFixed(1).replace(".", ",")}</strong>
      <span className="text-muted-foreground">({count} avis)</span>
      <span className="sr-only">Note moyenne sur 5</span>
    </span>
  );
}

export function VehicleCard({ v, priority = false }: { v: PublicVehicle; priority?: boolean }) {
  const specs = [
    v.seats ? { icon: UsersRound, label: `${v.seats} places` } : null,
    v.luggageCount ? { icon: Luggage, label: `${v.luggageCount} bagages` } : null,
    optLabel(TRANSMISSIONS, v.transmission) ? { icon: Gauge, label: optLabel(TRANSMISSIONS, v.transmission)! } : null,
    optLabel(FUELS, v.fuel) ? { icon: Fuel, label: optLabel(FUELS, v.fuel)! } : null,
  ].filter(Boolean) as { icon: typeof Fuel; label: string }[];
  const name = `${v.brand} ${v.model}`;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-[0_1px_0_rgba(0,0,0,0.02)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-28px_rgba(8,8,8,0.45)]">
      <div className="relative aspect-[4/3] overflow-hidden bg-ink">
        {v.coverImage ? (
          <Image
            src={v.coverImage}
            alt={`${name}${v.illustration ? " (illustration)" : ""}`}
            fill
            preload={priority}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-700 group-hover:scale-105"
            unoptimized={v.coverImage.startsWith("/api/")}
          />
        ) : (
          <div className="flex h-full items-center justify-center font-display text-2xl text-gold-light/60">{name}</div>
        )}
        {v.categoryName && (
          <span className="absolute top-3 left-3 rounded-full bg-ink/80 px-3 py-1 text-[0.7rem] font-semibold tracking-wider text-gold-light uppercase backdrop-blur">
            {v.categoryName}
          </span>
        )}
        <AvailabilityBadge value={v.availability} className="absolute top-3 right-3 bg-white/95" />
        {v.illustration && <span className="absolute bottom-3 left-3 rounded bg-white/90 px-2 py-0.5 text-[0.65rem] font-medium text-graphite">Photo d&apos;illustration</span>}
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div>
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-semibold text-ink">
              <Link href={`/vehicules/${v.slug}`} className="after:absolute after:inset-0">
                {name}
                {v.version ? <span className="font-normal text-muted-foreground"> {v.version}</span> : null}
              </Link>
            </h3>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <RatingBadge avg={v.ratingAvg} count={v.ratingCount} />
            {v.comfortLevel && <span className="text-xs text-muted-foreground">Niveau {comfortLevelLabel(v.comfortLevel)}</span>}
          </div>
          {v.shortDescription && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{v.shortDescription}</p>}
        </div>
        {specs.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-graphite/80">
            {specs.map((s) => (
              <li key={s.label} className="flex items-center gap-1.5">
                <s.icon className="size-3.5 text-gold" />
                {s.label}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-4">
          <div>
            <PriceTag v={v} />
            <p className="mt-0.5 text-xs text-muted-foreground">Avec chauffeur</p>
          </div>
          <CompareToggle slug={v.slug} label={name} />
        </div>
      </div>
    </article>
  );
}

export function CtaBand({
  title = "Un déplacement à organiser ?",
  text = "Décrivez votre besoin : notre équipe vous répond avec une proposition adaptée.",
}: {
  title?: string;
  text?: string;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-ink py-20 text-white">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(60%_80%_at_80%_20%,rgba(201,154,50,0.22),transparent)]" aria-hidden />
      <div className="container-page flex flex-col items-start gap-8 md:flex-row md:items-center md:justify-between">
        <Reveal className="max-w-xl space-y-3">
          <h2 className="font-display text-4xl font-semibold md:text-5xl">{title}</h2>
          <p className="text-white/65">{text}</p>
        </Reveal>
        <div className="flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/reservation" className="h-12 px-6 text-base font-semibold">
            Demander une réservation
          </ButtonLink>
          <ButtonLink
            href="/reservation?type=devis"
            variant="outline"
            className="h-12 border-white/25 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white"
          >
            Demander un devis
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
