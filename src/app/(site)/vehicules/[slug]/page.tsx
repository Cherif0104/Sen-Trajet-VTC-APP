import { jsonLdHtml } from "@/lib/json-ld";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Check, ChevronRight, FileText, Fuel, Gauge, Luggage, MessageCircle, Minus, Phone, ShieldCheck, Star, UsersRound } from "lucide-react";
import { AvailabilityBadge, CtaBand, RatingBadge, VehicleCard } from "@/components/site/blocks";
import { CompareToggle } from "@/components/site/compare";
import { FeatureIcon } from "@/components/feature-icon";
import { ReportReviewButton, TrackView } from "@/components/site/vehicle-extras";
import { VehicleGallery, type GalleryItem } from "@/components/site/vehicle-gallery";
import { ButtonLink } from "@/components/ui/button-link";
import {
  bodyTypeLabel,
  comfortLevelLabel,
  drivetrainLabel,
  FEATURE_GROUPS,
  PRICE_FORMULAS,
  PRICE_INCLUDE_ITEMS,
  REVIEW_CRITERIA,
  VEHICLE_VIEWS,
  videoEmbed,
} from "@/lib/catalog";
import { FUELS, optLabel, SERVICES, TRANSMISSIONS } from "@/lib/domain";
import { fcfa, fdate, num, telLink, waLink } from "@/lib/format";
import { SITE_URL } from "@/lib/site";
import { getPublishedVehicle, listPublishedVehicles } from "@/server/queries/catalog";
import { getSettings } from "@/server/settings";

// Pages préparées à la première visite puis mises en cache (régénérées toutes les 10 minutes ou à chaque modification).
export function generateStaticParams() {
  return [];
}

const absolute = (url: string) => (url.startsWith("http") ? url : `${SITE_URL}${url}`);

export async function generateMetadata({ params }: PageProps<"/vehicules/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const v = await getPublishedVehicle(slug);
  if (!v) return { title: "Véhicule introuvable" };
  const name = `${v.brand} ${v.model}${v.version ? ` ${v.version}` : ""}`;
  const cat = v.category?.name ? ` · ${v.category.name}` : "";
  const facts = [v.seats ? `${v.seats} places` : null, v.luggageCount ? `${v.luggageCount} bagages` : null, optLabel(TRANSMISSIONS, v.transmission)].filter(Boolean).join(", ");
  return {
    title: `${name} avec chauffeur au Sénégal${cat}`,
    description: v.shortDescription ?? `Location du ${name} avec chauffeur à Dakar et au Sénégal${facts ? ` : ${facts}` : ""}. Disponibilité, équipements et devis en ligne.`,
    alternates: { canonical: `/vehicules/${v.slug}` },
    openGraph: { images: v.coverImage ? [{ url: v.coverImage }] : undefined },
  };
}

export default async function VehiclePage({ params }: PageProps<"/vehicules/[slug]">) {
  const { slug } = await params;
  const [v, settings] = await Promise.all([getPublishedVehicle(slug), getSettings()]);
  if (!v) notFound();
  const title = `${v.brand} ${v.model}`;
  const similar = (await listPublishedVehicles({ category: v.family?.slug ?? v.category?.slug, limit: 4 })).filter((x) => x.id !== v.id).slice(0, 3);

  const sideOfView = (view: string | null) => VEHICLE_VIEWS.find((x) => x.value === view)?.side ?? null;
  const images: GalleryItem[] = v.images.length
    ? v.images.map((img) => ({ type: "image", url: img.url, alt: img.alt, caption: img.caption, view: img.view, side: sideOfView(img.view), illustration: img.isIllustration }))
    : v.coverImage
      ? [{ type: "image", url: v.coverImage, alt: title, caption: null, view: null, side: null, illustration: v.coverImage.startsWith("/images/") }]
      : [];
  const videos: GalleryItem[] = v.videos.flatMap((x) => {
    const e = videoEmbed(x.url);
    return e ? [{ type: "video" as const, kind: e.kind, src: e.src, title: x.title ?? null }] : [];
  });
  const gallery = [...images, ...videos];
  const onlyIllustrations = images.length > 0 && images.every((i) => i.type === "image" && i.illustration);

  type Row = [string, string | null];
  const raw: { title: string; rows: Row[] }[] = [
    {
      title: "Général",
      rows: [
        ["Catégorie", v.category?.name ?? null],
        ["Carrosserie", bodyTypeLabel(v.bodyType)],
        ["Version", v.version],
        ["Année", v.year ? String(v.year) : null],
        ["Mise en circulation", v.circulationYear ? String(v.circulationYear) : null],
        ["Niveau de confort", comfortLevelLabel(v.comfortLevel)],
        ["Couleur extérieure", v.color],
        ["Couleur intérieure", v.interiorColor],
      ],
    },
    {
      title: "Motorisation",
      rows: [
        ["Motorisation", v.engine],
        ["Énergie", optLabel(FUELS, v.fuel)],
        ["Boîte de vitesses", optLabel(TRANSMISSIONS, v.transmission)],
        ["Transmission", drivetrainLabel(v.drivetrain)],
        ["Kilométrage", v.mileage ? `${num(v.mileage)} km` : null],
      ],
    },
    {
      title: "Capacités",
      rows: [
        ["Passagers", v.seats ? `${v.seats} places` : null],
        ["Chauffeur", v.driversCount > 1 ? `${v.driversCount} chauffeurs` : "1 chauffeur professionnel"],
        ["Portes", v.doors ? String(v.doors) : null],
        ["Bagages", v.luggageCount ? `${v.luggageCount} grandes valises${v.luggage ? ` (${v.luggage})` : ""}` : v.luggage],
        ["Coffre", v.trunkCapacity],
        ["Charge utile", v.payloadKg ? `${num(v.payloadKg)} kg` : null],
        ["Volume utile", v.cargoVolumeM3 ? `${String(v.cargoVolumeM3).replace(".", ",")} m³` : null],
      ],
    },
    {
      title: "Dimensions",
      rows: [
        ["Longueur", v.lengthMm ? `${num(v.lengthMm)} mm` : null],
        ["Largeur", v.widthMm ? `${num(v.widthMm)} mm` : null],
        ["Hauteur", v.heightMm ? `${num(v.heightMm)} mm` : null],
        ["Poids à vide", v.weightKg ? `${num(v.weightKg)} kg` : null],
      ],
    },
  ];
  const groups = raw.map((g) => ({ ...g, rows: g.rows.filter(([, val]) => val) })).filter((g) => g.rows.length);
  const specCount = groups.reduce((n, g) => n + g.rows.length, 0);

  const prices = v.showPrices ? PRICE_FORMULAS.map((f) => ({ ...f, amount: v[f.key] })).filter((p): p is typeof p & { amount: number } => typeof p.amount === "number" && p.amount > 0) : [];
  const includes = !v.showPrices ? [] : PRICE_INCLUDE_ITEMS.map((it) => ({ ...it, state: it.value === "chauffeur" ? "inclus" : v.priceIncludes[it.value] })).filter((it) => it.state);
  const terms = [
    v.minDuration ? ["Durée minimale", v.minDuration] : null,
    v.includedKm ? ["Kilométrage inclus", `${num(v.includedKm)} km par jour`] : null,
    v.extraKmPrice ? ["Kilomètre supplémentaire", fcfa(v.extraKmPrice)] : null,
    v.depositPct ? ["Acompte à la réservation", `${v.depositPct} %`] : null,
  ].filter(Boolean) as [string, string][];

  const featureGroups = [
    ...FEATURE_GROUPS.map((g) => ({ label: g.label, items: v.features.filter((f) => f.group === g.value) })),
    { label: "Autres", items: v.features.filter((f) => !FEATURE_GROUPS.some((g) => g.value === f.group)) },
  ].filter((g) => g.items.length);
  const services = SERVICES.filter((s) => v.serviceTypes.includes(s.value));
  const rs = v.reviewSummary;

  const waText = `Bonjour SENTRAJET PREMIUM, je suis intéressé(e) par le véhicule ${title}${v.version ? ` ${v.version}` : ""} (${SITE_URL}/vehicules/${v.slug}). Est-il disponible ? Date souhaitée : …`;
  const crumbs = [
    { name: "Accueil", href: "/" },
    { name: "Véhicules", href: "/vehicules" },
    ...(v.family ? [{ name: v.family.name, href: `/vehicules/categorie/${v.family.slug}` }] : []),
    ...(v.category ? [{ name: v.category.name, href: `/vehicules/categorie/${v.category.slug}` }] : []),
  ];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Car",
        name: `${title}${v.version ? ` ${v.version}` : ""}`,
        brand: { "@type": "Brand", name: v.brand },
        model: v.model,
        vehicleModelDate: v.year ? String(v.year) : undefined,
        vehicleSeatingCapacity: v.seats ?? undefined,
        numberOfDoors: v.doors ?? undefined,
        fuelType: optLabel(FUELS, v.fuel) ?? undefined,
        vehicleTransmission: optLabel(TRANSMISSIONS, v.transmission) ?? undefined,
        bodyType: bodyTypeLabel(v.bodyType) ?? undefined,
        driveWheelConfiguration: drivetrainLabel(v.drivetrain) ?? undefined,
        color: v.color ?? undefined,
        image: images.filter((i) => i.type === "image").map((i) => absolute((i as { url: string }).url)),
        url: `${SITE_URL}/vehicules/${v.slug}`,
        description: v.shortDescription ?? v.description?.slice(0, 300) ?? undefined,
        additionalProperty: v.features.slice(0, 20).map((f) => ({ "@type": "PropertyValue", name: f.name, value: true })),
        ...(rs ? { aggregateRating: { "@type": "AggregateRating", ratingValue: rs.vehicle, reviewCount: rs.count, bestRating: 5, worstRating: 1 } } : {}),
        ...(rs
          ? {
              review: v.reviews.slice(0, 5).map((r) => ({
                "@type": "Review",
                author: { "@type": "Person", name: r.authorName },
                datePublished: (r.publishedAt ?? r.createdAt).toISOString().slice(0, 10),
                reviewRating: { "@type": "Rating", ratingValue: r.vehicleRating, bestRating: 5, worstRating: 1 },
                reviewBody: r.comment ?? undefined,
              })),
            }
          : {}),
        ...(prices.length
          ? {
              offers: {
                "@type": "AggregateOffer",
                priceCurrency: "XOF",
                lowPrice: Math.min(...prices.map((p) => p.amount)),
                offerCount: prices.length,
                availability: v.availability === "indisponible" || v.availability === "maintenance" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
                seller: { "@type": "Organization", name: "SENTRAJET PREMIUM", url: SITE_URL },
              },
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [...crumbs, { name: title, href: `/vehicules/${v.slug}` }].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${SITE_URL}${c.href === "/" ? "" : c.href}` })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <TrackView kind="vehicle" id={v.id} />
      <div className="bg-ink pt-[4.25rem]" />
      <section className="bg-white py-8 md:py-12">
        <div className="container-page space-y-6">
          <nav aria-label="Fil d'Ariane">
            <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {crumbs.map((c) => (
                <li key={c.href} className="flex items-center gap-1.5">
                  <Link href={c.href} className="hover:text-ink">
                    {c.name}
                  </Link>
                  <ChevronRight className="size-3" aria-hidden />
                </li>
              ))}
              <li className="text-ink" aria-current="page">
                {title}
              </li>
            </ol>
          </nav>
          <div className="grid gap-10 lg:grid-cols-[1.35fr_1fr]">
            <div className="min-w-0 space-y-2">
              <VehicleGallery items={gallery} title={title} />
              {onlyIllustrations && <p className="text-xs text-muted-foreground">Les visuels présentés illustrent le modèle. Les photos du véhicule exact vous sont transmises sur demande.</p>}
            </div>
            <div className="space-y-6">
              <div className="space-y-3">
                {v.category && <p className="text-xs font-semibold tracking-[0.25em] text-gold-deep uppercase">{v.category.name}</p>}
                <h1 className="font-display text-4xl leading-none font-semibold md:text-5xl">
                  {title}
                  {v.version && <span className="block pt-2 font-sans text-lg font-normal text-muted-foreground">{v.version}</span>}
                </h1>
                <div className="flex flex-wrap items-center gap-3">
                  <AvailabilityBadge value={v.availability} />
                  <RatingBadge avg={rs?.vehicle ?? null} count={rs?.count ?? 0} className="text-sm" />
                </div>
                {v.shortDescription && <p className="text-graphite/80">{v.shortDescription}</p>}
                <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-graphite">
                  {v.seats ? (
                    <li className="flex items-center gap-1.5">
                      <UsersRound className="size-4 text-gold" /> {v.seats} places
                    </li>
                  ) : null}
                  {v.luggageCount ? (
                    <li className="flex items-center gap-1.5">
                      <Luggage className="size-4 text-gold" /> {v.luggageCount} bagages
                    </li>
                  ) : null}
                  {optLabel(TRANSMISSIONS, v.transmission) && (
                    <li className="flex items-center gap-1.5">
                      <Gauge className="size-4 text-gold" /> {optLabel(TRANSMISSIONS, v.transmission)}
                    </li>
                  )}
                  {optLabel(FUELS, v.fuel) && (
                    <li className="flex items-center gap-1.5">
                      <Fuel className="size-4 text-gold" /> {optLabel(FUELS, v.fuel)}
                    </li>
                  )}
                </ul>
              </div>

              <div className="rounded-2xl border border-border bg-mist p-5">
                {prices.length > 0 ? (
                  <>
                    <p className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Tarifs indicatifs avec chauffeur</p>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                      {prices.map((p) => (
                        <div key={p.key}>
                          <dt className="text-xs text-muted-foreground">{p.label}</dt>
                          <dd className="text-lg font-semibold">
                            {p.key === "priceTrip" && <span className="text-xs font-normal text-muted-foreground">dès </span>}
                            {fcfa(p.amount)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-xs text-muted-foreground">Le montant final est confirmé sur devis selon les dates, l&apos;itinéraire et les options.</p>
                  </>
                ) : (
                  <div>
                    <p className="text-lg font-semibold text-ink">Tarif sur devis</p>
                    <p className="text-sm text-muted-foreground">Le tarif dépend de la durée, du trajet et des options. Recevez votre devis personnalisé avec chauffeur.</p>
                  </div>
                )}
                {includes.length > 0 && (
                  <ul className="mt-4 grid gap-1.5 border-t border-border pt-4 text-sm sm:grid-cols-2">
                    {includes.map((it) => (
                      <li key={it.value} className="flex items-center gap-2">
                        {it.state === "inclus" ? <Check className="size-4 text-emerald-600" aria-hidden /> : <Minus className="size-4 text-muted-foreground" aria-hidden />}
                        <span className={it.state === "inclus" ? "" : "text-muted-foreground"}>
                          {it.label} {it.state === "inclus" ? "inclus" : "non inclus"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <ButtonLink href={`/reservation?vehicule=${v.slug}&type=devis`} className="h-12 text-base font-semibold">
                  <FileText className="size-4" /> Demander un devis
                </ButtonLink>
                <ButtonLink href={`/reservation?vehicule=${v.slug}`} variant="outline" className="h-12 text-base font-semibold">
                  <CalendarDays className="size-4" /> Réserver
                </ButtonLink>
                <a
                  href={waLink(settings.company.whatsapp, waText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 text-sm font-semibold text-[#0b6b38] hover:bg-[#25D366]/20"
                >
                  <MessageCircle className="size-4" /> Contacter sur WhatsApp
                </a>
                <a href={telLink(settings.company.phone)} className="inline-flex h-12 items-center justify-center gap-2 rounded-lg text-sm font-medium text-graphite hover:text-gold">
                  <Phone className="size-4" /> {settings.company.phone}
                </a>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="size-4 text-gold" /> Chauffeur professionnel inclus · réponse rapide
                </p>
                <CompareToggle slug={v.slug} label={title} />
              </div>
            </div>
          </div>

          <div className="grid gap-10 pt-6 lg:grid-cols-[1.35fr_1fr]">
            <div className="min-w-0 space-y-10">
              {(v.description || v.usages || services.length > 0) && (
                <section className="space-y-4">
                  <h2 className="text-xl font-semibold">Présentation</h2>
                  {v.description && <p className="leading-relaxed whitespace-pre-line text-graphite/85">{v.description}</p>}
                  {v.usages && (
                    <p className="text-sm text-graphite/85">
                      <span className="font-semibold">Usages recommandés : </span>
                      {v.usages}
                    </p>
                  )}
                  {services.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {services.map((s) => (
                        <Link key={s.value} href={`/prestations/${s.slug}`} className="rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:border-gold">
                          {s.title}
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {(featureGroups.length > 0 || v.customFeatures.length > 0) && (
                <section className="space-y-5">
                  <h2 className="text-xl font-semibold">Équipements</h2>
                  {featureGroups.map((g) => (
                    <div key={g.label} className="space-y-2.5">
                      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</h3>
                      <ul className="grid gap-2 sm:grid-cols-2">
                        {g.items.map((f) => (
                          <li key={f.id} className="flex items-center gap-2.5 text-sm">
                            <span className="inline-flex size-8 items-center justify-center rounded-full bg-accent text-gold-deep">
                              <FeatureIcon name={f.icon} className="size-4" />
                            </span>
                            {f.name}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  {v.customFeatures.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Spécificités</h3>
                      <ul className="grid gap-2 sm:grid-cols-2">
                        {v.customFeatures.map((f) => (
                          <li key={f} className="flex items-center gap-2.5 text-sm">
                            <span className="inline-flex size-8 items-center justify-center rounded-full bg-accent text-gold-deep">
                              <Check className="size-4" />
                            </span>
                            {f}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

              <section className="space-y-5" id="avis">
                <h2 className="text-xl font-semibold">Avis clients</h2>
                {!rs ? (
                  <div className="rounded-2xl border border-dashed border-border p-6">
                    <p className="font-semibold">Nouveau véhicule</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Aucun avis pour le moment. Seuls les clients ayant effectué une prestation avec ce véhicule peuvent déposer un avis, vérifié par notre équipe avant publication.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-6 rounded-2xl border border-border p-5 sm:grid-cols-[auto_1fr]">
                      <div className="text-center sm:pr-6 sm:text-left">
                        <p className="font-display text-5xl font-semibold">{rs.vehicle.toFixed(1).replace(".", ",")}</p>
                        <p className="mt-1 flex justify-center gap-0.5 sm:justify-start" aria-label={`${rs.vehicle} sur 5`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star key={n} className={`size-4 ${n <= Math.round(rs.vehicle) ? "fill-gold text-gold" : "text-border"}`} aria-hidden />
                          ))}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {rs.count} avis · {rs.verified} vérifié{rs.verified > 1 ? "s" : ""}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        {rs.distribution.map((d) => (
                          <div key={d.star} className="flex items-center gap-2 text-xs">
                            <span className="w-8">{d.star} ★</span>
                            <span className="h-2 flex-1 overflow-hidden rounded-full bg-mist">
                              <span className="block h-full rounded-full bg-gold" style={{ width: `${(d.count / rs.count) * 100}%` }} />
                            </span>
                            <span className="w-6 text-right text-muted-foreground">{d.count}</span>
                          </div>
                        ))}
                      </div>
                      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:col-span-2 sm:grid-cols-2">
                        {rs.criteria
                          .filter((c) => c.avg !== null)
                          .map((c) => (
                            <div key={c.value} className="flex justify-between gap-3">
                              <dt className="text-muted-foreground">{c.label}</dt>
                              <dd className="font-medium">{c.avg!.toFixed(1).replace(".", ",")}</dd>
                            </div>
                          ))}
                        {rs.service !== null && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">Qualité du service</dt>
                            <dd className="font-medium">{rs.service.toFixed(1).replace(".", ",")}</dd>
                          </div>
                        )}
                        {rs.driver !== null && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">Chauffeur (noté à part)</dt>
                            <dd className="font-medium">{rs.driver.toFixed(1).replace(".", ",")}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                    <ul className="space-y-4">
                      {v.reviews.map((r) => (
                        <li key={r.id} className="rounded-2xl border border-border p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold">
                              {r.authorName}
                              {r.verified && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[0.68rem] font-medium text-emerald-700">Client vérifié</span>}
                            </p>
                            <p className="text-xs text-muted-foreground">{fdate(r.publishedAt ?? r.createdAt)}</p>
                          </div>
                          <p className="mt-1 flex items-center gap-0.5" aria-label={`${r.vehicleRating} sur 5`}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star key={n} className={`size-3.5 ${n <= Math.round(r.vehicleRating) ? "fill-gold text-gold" : "text-border"}`} aria-hidden />
                            ))}
                          </p>
                          {r.comment && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-graphite/85">{r.comment}</p>}
                          <div className="mt-2">
                            <ReportReviewButton id={r.id} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <p className="text-xs text-muted-foreground">
                  Critères notés : {REVIEW_CRITERIA.map((c) => c.label.toLowerCase()).join(", ")}. Un seul avis par prestation.
                </p>
              </section>
            </div>

            <aside className="space-y-6">
              <section className="space-y-4">
                <h2 className="text-xl font-semibold">Caractéristiques</h2>
                {groups.map((g) => (
                  <div key={g.title}>
                    <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.title}</h3>
                    <dl className="divide-y divide-border rounded-2xl border border-border">
                      {g.rows.map(([k, val]) => (
                        <div key={k} className="flex justify-between gap-4 px-5 py-2.5 text-sm">
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="text-right font-medium">{val}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
                {specCount < 8 && <p className="text-xs text-muted-foreground">Les caractéristiques détaillées non affichées vous sont communiquées sur demande.</p>}
              </section>

              <section className="space-y-3 rounded-2xl border border-border p-5">
                <h2 className="text-base font-semibold">Disponibilité</h2>
                <AvailabilityBadge value={v.availability} />
                {v.availableFrom && v.availableFrom > new Date().toISOString().slice(0, 10) && <p className="text-sm">Disponible à partir du {fdate(v.availableFrom)}.</p>}
                {v.busy.length > 0 ? (
                  <div>
                    <p className="mb-1.5 text-sm text-muted-foreground">Périodes déjà réservées (90 prochains jours) :</p>
                    <ul className="space-y-1 text-sm">
                      {v.busy.slice(0, 8).map((b, i) => (
                        <li key={i} className="flex items-center gap-2">
                          <CalendarDays className="size-3.5 text-gold" aria-hidden />
                          {b.from === b.to ? fdate(b.from) : `du ${fdate(b.from)} au ${fdate(b.to)}`}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Aucune période réservée dans les 90 prochains jours. La disponibilité est confirmée à réception de votre demande.</p>
                )}
              </section>

              {(terms.length > 0 || v.bookingTerms || v.overageTerms || v.extraFees) && (
                <section className="space-y-3 rounded-2xl border border-border p-5">
                  <h2 className="text-base font-semibold">Conditions</h2>
                  {terms.length > 0 && (
                    <dl className="space-y-1.5 text-sm">
                      {terms.map(([k, val]) => (
                        <div key={k} className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="text-right font-medium">{val}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {v.bookingTerms && <p className="text-sm whitespace-pre-line text-graphite/85">{v.bookingTerms}</p>}
                  {v.overageTerms && (
                    <p className="text-sm whitespace-pre-line text-graphite/85">
                      <span className="font-medium">Dépassement : </span>
                      {v.overageTerms}
                    </p>
                  )}
                  {v.extraFees && (
                    <p className="text-sm whitespace-pre-line text-graphite/85">
                      <span className="font-medium">Frais supplémentaires : </span>
                      {v.extraFees}
                    </p>
                  )}
                </section>
              )}
            </aside>
          </div>

          {similar.length > 0 && (
            <section className="space-y-5 pt-6">
              <h2 className="text-xl font-semibold">Véhicules similaires</h2>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {similar.map((s) => (
                  <VehicleCard key={s.id} v={s} />
                ))}
              </div>
            </section>
          )}
        </div>
      </section>
      <CtaBand title="Ce véhicule vous intéresse ?" text="Envoyez votre demande : nous confirmons la disponibilité et vous adressons une proposition." />
    </>
  );
}
