import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Globe2, MapPin, Mountain } from "lucide-react";
import { CtaBand, PageHero, SectionHeading } from "@/components/site/blocks";
import { DESTINATION_KINDS } from "@/lib/domain";
import { listPublishedDestinations } from "@/server/queries/publications";

export const metadata: Metadata = {
  title: "Destinations : location avec chauffeur au Sénégal et vers la sous-région",
  description:
    "Véhicules avec chauffeur à Dakar, Thiès, Diourbel, Tambacounda, Kédougou, Dindéfelo, Saraya, Sabodala, Moussala et trajets vers le Mali, la Guinée, la Mauritanie et la Côte d'Ivoire.",
  alternates: { canonical: "/destinations" },
};

const ICON = { ville: MapPin, localite: Mountain, international: Globe2 } as const;
const INTRO: Record<string, string> = {
  ville: "Véhicules et chauffeurs disponibles dans les principales villes et régions.",
  localite: "Kédougou, surnommée « pied-de-boue », et les localités de l'Est : pistes, sites miniers, pays Bassari.",
  international: "Trajets avec chauffeur au-delà des frontières, sur devis spécifique et après vérification des documents.",
};

export default async function DestinationsPage() {
  const destinations = await listPublishedDestinations();
  return (
    <>
      <PageHero
        eyebrow="Destinations"
        title="Partout au Sénégal, et au-delà des frontières"
        intro="Nos véhicules et chauffeurs sont basés à Kédougou et dans la plupart des régions du Sénégal. Choisissez votre destination pour découvrir ce que nous y proposons."
        image="/images/interurbain.webp"
      />
      <section className="bg-white py-14 md:py-20">
        <div className="container-page space-y-16">
          {DESTINATION_KINDS.map((k) => {
            const items = destinations.filter((d) => d.kind === k.value);
            if (items.length === 0) return null;
            const Icon = ICON[k.value];
            return (
              <div key={k.value} className="space-y-6">
                <SectionHeading eyebrow={k.label} title={k.value === "international" ? "Trajets transfrontaliers" : k.value === "localite" ? "Kédougou et l'Est" : "Villes et régions"} intro={INTRO[k.value]} />
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((d) => (
                    <li key={d.id}>
                      <Link href={`/destinations/${d.slug}`} className="group flex h-full flex-col gap-3 rounded-2xl border border-border p-6 transition-colors hover:border-gold">
                        <span className="flex items-center gap-3">
                          <span className="flex size-10 items-center justify-center rounded-full bg-gold/10 text-gold">
                            <Icon className="size-5" />
                          </span>
                          <span>
                            <span className="block font-display text-xl font-semibold">{d.name}</span>
                            {d.region && <span className="text-xs text-muted-foreground">{d.region}</span>}
                          </span>
                        </span>
                        <span className="line-clamp-3 text-sm text-muted-foreground">{d.intro}</span>
                        <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-gold-deep">
                          Découvrir <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {destinations.length === 0 && <p className="text-center text-muted-foreground">Les pages destinations seront bientôt disponibles.</p>}
        </div>
      </section>
      <CtaBand title="Votre destination n'est pas listée ?" text="Nous étudions tout trajet avec chauffeur au Sénégal et dans la sous-région. Décrivez-nous votre besoin." />
    </>
  );
}
