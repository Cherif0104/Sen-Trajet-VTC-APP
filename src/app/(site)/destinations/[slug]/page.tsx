import { jsonLdHtml } from "@/lib/json-ld";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, MapPin } from "lucide-react";
import { CtaBand, PageHero, SectionHeading } from "@/components/site/blocks";
import { Paragraphs } from "@/components/site/paragraphs";
import { ButtonLink } from "@/components/ui/button-link";
import { SITE_URL } from "@/lib/site";
import { getPublishedDestination, listPublishedDestinations } from "@/server/queries/publications";
import { getSettings } from "@/server/settings";

const HERO = { ville: "/images/hero-sentrajet.webp", localite: "/images/mission-terrain.webp", international: "/images/interurbain.webp" } as Record<string, string>;

// Pages préparées à la première visite puis mises en cache (régénérées toutes les 10 minutes ou à chaque modification).
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/destinations/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const d = await getPublishedDestination(slug);
  if (!d) return {};
  return {
    title: { absolute: d.seoTitle || `${d.headline} | SENTRAJET PREMIUM` },
    description: d.seoDescription || d.intro.slice(0, 160),
    alternates: { canonical: `/destinations/${d.slug}` },
    openGraph: { title: d.seoTitle || d.headline, description: d.seoDescription || d.intro, images: [{ url: HERO[d.kind] ?? HERO.ville }] },
  };
}

export default async function DestinationPage({ params }: PageProps<"/destinations/[slug]">) {
  const { slug } = await params;
  const [d, all, settings] = await Promise.all([getPublishedDestination(slug), listPublishedDestinations(), getSettings()]);
  if (!d) notFound();
  const nearby = d.nearby.map((s) => all.find((x) => x.slug === s)).filter((x): x is NonNullable<typeof x> => !!x && x.id !== d.id);
  const reserveHref = `/reservation?type=devis&destination=${encodeURIComponent(d.name)}${d.kind === "ville" ? "" : "&service=interurbain"}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        name: d.headline,
        serviceType: "Location de véhicule avec chauffeur",
        description: d.intro,
        provider: { "@type": "LocalBusiness", name: "SENTRAJET PREMIUM", telephone: settings.company.phone, url: SITE_URL },
        areaServed: { "@type": d.kind === "international" ? "Country" : "Place", name: d.name },
        url: `${SITE_URL}/destinations/${d.slug}`,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Accueil", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "Destinations", item: `${SITE_URL}/destinations` },
          { "@type": "ListItem", position: 3, name: d.name, item: `${SITE_URL}/destinations/${d.slug}` },
        ],
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <PageHero eyebrow={d.region ?? "Destination"} title={d.headline} intro={d.intro} image={HERO[d.kind] ?? HERO.ville}>
        <div className="flex flex-col gap-3 pt-3 sm:flex-row">
          <ButtonLink href={reserveHref} className="h-12 px-6 text-base font-semibold">
            Demander un devis
          </ButtonLink>
          <ButtonLink
            href="/vehicules"
            variant="outline"
            className="h-12 border-white/30 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white"
          >
            Voir les véhicules
          </ButtonLink>
        </div>
      </PageHero>
      <section className="bg-white py-14 md:py-20">
        <div className="container-page grid gap-12 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-8">
            <nav aria-label="Fil d'Ariane" className="text-sm text-muted-foreground">
              <Link href="/destinations" className="hover:text-gold">
                Destinations
              </Link>{" "}
              / <span className="text-ink">{d.name}</span>
            </nav>
            <Paragraphs text={d.body} />
            <p className="rounded-xl border border-border bg-mist p-4 text-sm text-muted-foreground">
              Chaque prestation fait l&apos;objet d&apos;un devis écrit. La réservation est confirmée après vérification de la disponibilité du véhicule et du chauffeur.
            </p>
          </div>
          <aside className="space-y-6">
            {d.useCases.length > 0 && (
              <div className="rounded-2xl border border-border p-6">
                <h2 className="mb-4 font-display text-2xl font-semibold">Ce que nous organisons</h2>
                <ul className="space-y-3 text-sm">
                  {d.useCases.map((u) => (
                    <li key={u} className="flex items-start gap-3">
                      <Check className="mt-0.5 size-4 shrink-0 text-gold" />
                      {u}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="rounded-2xl bg-ink p-6 text-white">
              <p className="text-sm text-white/70">Une question sur un trajet vers {d.name} ?</p>
              <a href={`tel:${settings.company.phone.replace(/\s/g, "")}`} className="mt-2 block font-display text-2xl font-semibold text-gold-light">
                {settings.company.phone}
              </a>
              {settings.company.whatsapp && (
                <a
                  href={`https://wa.me/${settings.company.whatsapp}?text=${encodeURIComponent(`Bonjour, je souhaite un devis pour un trajet vers ${d.name}.`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block text-sm font-medium underline-offset-4 hover:underline"
                >
                  Écrire sur WhatsApp
                </a>
              )}
            </div>
          </aside>
        </div>
      </section>
      {nearby.length > 0 && (
        <section className="bg-mist py-14 md:py-20">
          <div className="container-page space-y-8">
            <SectionHeading eyebrow="À proximité" title="Destinations liées" />
            <ul className="flex flex-wrap gap-3">
              {nearby.map((n) => (
                <li key={n.id}>
                  <Link href={`/destinations/${n.slug}`} className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-4 py-2 text-sm font-medium hover:border-gold">
                    <MapPin className="size-4 text-gold" /> {n.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      <CtaBand title={`Un trajet vers ${d.name} ?`} text="Décrivez votre besoin : itinéraire, dates, nombre de passagers. Nous revenons vers vous avec un devis." />
    </>
  );
}
