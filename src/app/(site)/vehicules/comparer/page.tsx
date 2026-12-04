import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { AvailabilityBadge, PageHero, RatingBadge } from "@/components/site/blocks";
import { ClearCompare, CompareRemove, CompareRestore } from "@/components/site/compare";
import { ButtonLink } from "@/components/ui/button-link";
import { bodyTypeLabel, comfortLevelLabel, drivetrainLabel, FEATURE_GROUPS, PRICE_FORMULAS, PRICE_INCLUDE_ITEMS } from "@/lib/catalog";
import { FUELS, optLabel, TRANSMISSIONS } from "@/lib/domain";
import { fcfa, num } from "@/lib/format";
import { vehiclesForCompare } from "@/server/queries/catalog";

export const metadata: Metadata = {
  title: "Comparer des véhicules",
  description: "Comparez jusqu'à quatre véhicules avec chauffeur : capacités, confort, équipements, tarifs et disponibilité.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/vehicules/comparer" },
};

export default async function ComparePage({ searchParams }: PageProps<"/vehicules/comparer">) {
  const sp = await searchParams;
  const raw = (Array.isArray(sp.v) ? sp.v.join(",") : (sp.v ?? "")).slice(0, 400);
  const slugs = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-z0-9-]{1,120}$/.test(s));
  const list = slugs.length ? await vehiclesForCompare(slugs) : [];

  if (list.length < 2) {
    return (
      <>
        {!slugs.length && !sp.vide && <CompareRestore />}
        <PageHero eyebrow="Comparateur" title="Comparer des véhicules" intro="Sélectionnez de deux à quatre véhicules dans le catalogue avec le bouton « Comparer », puis retrouvez-les ici côte à côte." />
        <section className="bg-mist py-14">
          <div className="container-page">
            <div className="rounded-2xl border border-dashed border-border bg-white px-6 py-16 text-center">
              <p className="text-lg font-semibold">{list.length === 1 ? "Ajoutez au moins un autre véhicule." : "Aucun véhicule sélectionné."}</p>
              <p className="mt-2 text-sm text-muted-foreground">Le comparateur garde votre sélection sur cet appareil.</p>
              <ButtonLink href="/vehicules" className="mt-6 h-11">
                Parcourir le catalogue
              </ButtonLink>
            </div>
          </div>
        </section>
      </>
    );
  }

  const yes = <Check className="mx-auto size-4 text-emerald-600" aria-label="Oui" />;
  const no = <Minus className="mx-auto size-4 text-border" aria-label="Non renseigné" />;
  type V = (typeof list)[number];
  const rows: { label: string; cell: (v: V) => React.ReactNode }[] = [
    { label: "Disponibilité", cell: (v) => <AvailabilityBadge value={v.availability} /> },
    { label: "Avis clients", cell: (v) => <RatingBadge avg={v.reviewSummary?.vehicle ?? null} count={v.reviewSummary?.count ?? 0} /> },
    { label: "Catégorie", cell: (v) => v.category?.name },
    { label: "Carrosserie", cell: (v) => bodyTypeLabel(v.bodyType) },
    { label: "Niveau de confort", cell: (v) => comfortLevelLabel(v.comfortLevel) },
    { label: "Passagers", cell: (v) => (v.seats ? `${v.seats} places` : null) },
    { label: "Bagages", cell: (v) => (v.luggageCount ? `${v.luggageCount} valises` : v.luggage) },
    { label: "Coffre", cell: (v) => v.trunkCapacity },
    { label: "Charge utile", cell: (v) => (v.payloadKg ? `${num(v.payloadKg)} kg` : null) },
    { label: "Année", cell: (v) => v.year },
    { label: "Motorisation", cell: (v) => v.engine },
    { label: "Énergie", cell: (v) => optLabel(FUELS, v.fuel) },
    { label: "Boîte", cell: (v) => optLabel(TRANSMISSIONS, v.transmission) },
    { label: "Transmission", cell: (v) => drivetrainLabel(v.drivetrain) },
    ...PRICE_FORMULAS.map((f) => ({ label: `Tarif ${f.label.toLowerCase()}`, cell: (v: V) => (v.showPrices && v[f.key] ? fcfa(v[f.key]!) : null) })),
    ...PRICE_INCLUDE_ITEMS.filter((i) => i.value !== "chauffeur").map((i) => ({
      label: `${i.label} dans le tarif`,
      cell: (v: V) => (v.priceIncludes[i.value] === "inclus" ? "Inclus" : v.priceIncludes[i.value] === "exclu" ? "Non inclus" : null),
    })),
  ];
  const allFeatures = new Map<string, { name: string; group: string }>();
  for (const v of list) for (const f of v.features) allFeatures.set(f.slug, { name: f.name, group: f.group });

  return (
    <>
      <PageHero eyebrow="Comparateur" title="Comparer des véhicules" intro="Toutes les informations affichées proviennent des fiches validées. Une case vide signifie que l'information n'est pas renseignée." />
      <section className="bg-mist py-10 md:py-14">
        <div className="container-page space-y-4">
          <div className="flex justify-end">
            <ClearCompare />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-white">
            <table className="w-full min-w-[640px] table-fixed text-sm">
              <caption className="sr-only">Comparaison de {list.length} véhicules</caption>
              <thead>
                <tr className="align-top">
                  <th scope="col" className="sticky left-0 z-10 w-36 bg-white p-4 text-left text-xs font-semibold text-muted-foreground md:w-48">
                    Véhicule
                  </th>
                  {list.map((v) => (
                    <th key={v.id} scope="col" className="p-4 text-left font-normal">
                      <div className="relative mb-3 aspect-[4/3] overflow-hidden rounded-lg bg-ink">
                        {v.coverImage && <Image src={v.coverImage} alt="" fill sizes="240px" className="object-cover" unoptimized={v.coverImage.startsWith("/api/")} />}
                      </div>
                      <Link href={`/vehicules/${v.slug}`} className="block font-semibold text-ink hover:text-gold-deep">
                        {v.brand} {v.model}
                        {v.version && <span className="block text-xs font-normal text-muted-foreground">{v.version}</span>}
                      </Link>
                      <div className="mt-2">
                        <CompareRemove slug={v.slug} others={list.filter((x) => x.id !== v.id).map((x) => x.slug)} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const cells = list.map((v) => r.cell(v));
                  if (cells.every((c) => c === null || c === undefined || c === "")) return null;
                  return (
                    <tr key={r.label}>
                      <th scope="row" className="sticky left-0 bg-white px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                        {r.label}
                      </th>
                      {cells.map((c, i) => (
                        <td key={list[i].id} className="px-4 py-3">
                          {c ?? <span className="text-muted-foreground">—</span>}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {FEATURE_GROUPS.map((g) => {
                  const feats = [...allFeatures.entries()].filter(([, f]) => f.group === g.value);
                  if (!feats.length) return null;
                  return [
                    <tr key={g.value} className="bg-mist/60">
                      <th scope="rowgroup" colSpan={list.length + 1} className="px-4 py-2 text-left text-xs font-semibold tracking-wide uppercase">
                        {g.label}
                      </th>
                    </tr>,
                    ...feats.map(([slug, f]) => (
                      <tr key={slug}>
                        <th scope="row" className="sticky left-0 bg-white px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">
                          {f.name}
                        </th>
                        {list.map((v) => (
                          <td key={v.id} className="px-4 py-2.5 text-center">
                            {v.features.some((x) => x.slug === slug) ? yes : no}
                          </td>
                        ))}
                      </tr>
                    )),
                  ];
                })}
                <tr>
                  <th scope="row" className="sticky left-0 bg-white px-4 py-4 text-left text-xs font-medium text-muted-foreground">
                    Demande
                  </th>
                  {list.map((v) => (
                    <td key={v.id} className="space-y-2 px-4 py-4">
                      <ButtonLink href={`/reservation?vehicule=${v.slug}&type=devis`} size="sm" className="w-full">
                        Devis
                      </ButtonLink>
                      <ButtonLink href={`/reservation?vehicule=${v.slug}`} size="sm" variant="outline" className="w-full">
                        Réserver
                      </ButtonLink>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">« — » : information non renseignée sur la fiche. Un équipement n&apos;est indiqué que s&apos;il a été vérifié sur le véhicule.</p>
        </div>
      </section>
    </>
  );
}
