import type { Metadata } from "next";
import { PageHero } from "@/components/site/blocks";
import { CatalogView, parseFilters } from "@/components/site/catalog-view";

export const metadata: Metadata = {
  title: "Location de véhicules avec chauffeur au Sénégal : catalogue",
  description:
    "Berlines, SUV et 4x4, vans, minibus, véhicules premium et utilitaires avec chauffeur à Dakar et partout au Sénégal. Filtrez par places, bagages, confort et équipements, comparez et demandez un devis.",
  alternates: { canonical: "/vehicules" },
};

export default async function VehiclesPage({ searchParams }: PageProps<"/vehicules">) {
  const filters = parseFilters(await searchParams);
  return (
    <>
      <PageHero
        eyebrow="Catalogue de la flotte"
        title="Nos véhicules avec chauffeur"
        intro="Choisissez par famille, filtrez selon vos passagers, vos bagages et le confort attendu, comparez jusqu'à quatre véhicules. Vous hésitez ? Demandez un devis : nous vous conseillons."
        image="/images/ford-fusion.webp"
      />
      <section className="bg-mist py-10 md:py-14">
        <div className="container-page">
          <CatalogView filters={filters} basePath="/vehicules" />
        </div>
      </section>
    </>
  );
}
