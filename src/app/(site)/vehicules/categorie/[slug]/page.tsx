import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PageHero } from "@/components/site/blocks";
import { CatalogView, parseFilters } from "@/components/site/catalog-view";
import { TrackView } from "@/components/site/vehicle-extras";
import { jsonLdHtml } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";
import { categoryTree, publishedCountByCategory } from "@/server/queries/catalog";

const findCategory = cache(async (slug: string) => {
  const tree = await categoryTree();
  for (const f of tree) {
    if (f.slug === slug) return { category: f, family: null };
    const c = f.children.find((x) => x.slug === slug);
    if (c) return { category: c, family: f };
  }
  return null;
});

export async function generateMetadata({ params }: PageProps<"/vehicules/categorie/[slug]">): Promise<Metadata> {
  const found = await findCategory((await params).slug);
  if (!found) return {};
  const { category, family } = found;
  const title = `${category.name} avec chauffeur au Sénégal`;
  const counts = await publishedCountByCategory();
  const empty = family !== null && !counts.get(category.id);
  return {
    // Une sous-catégorie encore vide n'est pas proposée aux moteurs de recherche.
    ...(empty ? { robots: { index: false, follow: true } } : {}),
    title,
    description: (category.description ?? family?.description ?? `${category.name} avec chauffeur à Dakar et partout au Sénégal.`) + " Comparez les modèles et demandez un devis.",
    alternates: { canonical: `/vehicules/categorie/${category.slug}` },
    openGraph: { title },
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/vehicules/categorie/[slug]">) {
  const { slug } = await params;
  const found = await findCategory(slug);
  if (!found) notFound();
  const { category, family } = found;
  const filters = parseFilters(await searchParams, category.slug);
  const url = `${SITE_URL}/vehicules/categorie/${category.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Véhicules", item: `${SITE_URL}/vehicules` },
      ...(family ? [{ "@type": "ListItem", position: 3, name: family.name, item: `${SITE_URL}/vehicules/categorie/${family.slug}` }] : []),
      { "@type": "ListItem", position: family ? 4 : 3, name: category.name, item: url },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <TrackView kind="category" id={category.id} />
      <PageHero
        eyebrow={family ? family.name : "Famille de véhicules"}
        title={`${category.name} avec chauffeur`}
        intro={category.description ?? family?.description ?? "Véhicules avec chauffeur à Dakar et partout au Sénégal, sur réservation ou sur devis."}
        image={category.image ?? family?.image ?? "/images/ford-fusion.webp"}
      />
      <section className="bg-mist py-10 md:py-14">
        <div className="container-page">
          <CatalogView filters={filters} basePath={`/vehicules/categorie/${category.slug}`} lockedCategory={category.slug} />
        </div>
      </section>
    </>
  );
}
