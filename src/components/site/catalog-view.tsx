import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { VehicleCard } from "@/components/site/blocks";
import { ButtonLink } from "@/components/ui/button-link";
import { COMFORT_LEVELS, FEATURE_GROUPS } from "@/lib/catalog";
import { FUELS, SERVICES, TRANSMISSIONS } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { catalogFacets, categoryTree, listFeatures, listPublishedVehicles, type CatalogFilters } from "@/server/queries/catalog";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

/** Filtres lus dans l'URL : chaque recherche a une adresse partageable. */
export function parseFilters(sp: SP, category?: string): CatalogFilters {
  return {
    category: category ?? one(sp.categorie).slice(0, 80),
    q: one(sp.q).slice(0, 60),
    brand: one(sp.marque).slice(0, 40),
    seats: Number(one(sp.places)) || undefined,
    luggage: Number(one(sp.bagages)) || undefined,
    yearMin: Number(one(sp.annee)) || undefined,
    transmission: one(sp.boite),
    fuel: one(sp.carburant),
    comfort: one(sp.confort),
    service: one(sp.prestation),
    budget: Number(one(sp.budget)) || undefined,
    availableNow: one(sp.dispo) === "1",
    features: many(sp.equipement).slice(0, 10),
  };
}

const PARAM: Record<string, string> = {
  q: "q",
  brand: "marque",
  seats: "places",
  luggage: "bagages",
  yearMin: "annee",
  transmission: "boite",
  fuel: "carburant",
  comfort: "confort",
  service: "prestation",
  budget: "budget",
};

export async function CatalogView({ filters, basePath, lockedCategory }: { filters: CatalogFilters; basePath: string; lockedCategory?: string }) {
  const [tree, vehicles, facets, features] = await Promise.all([categoryTree(), listPublishedVehicles(filters), catalogFacets(), listFeatures()]);
  const activeFamily = tree.find((f) => f.slug === filters.category || f.children.some((c) => c.slug === filters.category));
  const advanced = Object.keys(PARAM).filter((k) => filters[k as keyof CatalogFilters]).length + (filters.availableNow ? 1 : 0) + (filters.features?.length ?? 0);
  const keep = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, name] of Object.entries(PARAM)) {
      const v = filters[k as keyof CatalogFilters];
      if (v) p.set(name, String(v));
    }
    if (filters.availableNow) p.set("dispo", "1");
    for (const f of filters.features ?? []) p.append("equipement", f);
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    return p.toString();
  };
  const catHref = (slug: string) => {
    const q = keep({});
    return `${slug ? `/vehicules/categorie/${slug}` : "/vehicules"}${q ? `?${q}` : ""}`;
  };
  const selectCls = "h-11 w-full appearance-none rounded-lg border border-input bg-white px-3 text-sm text-foreground";
  const labelCls = "grid gap-1.5 text-xs font-medium text-muted-foreground";
  const pill = (active: boolean) => cn("shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors", active ? "border-ink bg-ink text-gold-light" : "border-border bg-white hover:border-ink");

  return (
    <div className="space-y-6">
      <nav aria-label="Familles de véhicules" className="space-y-3">
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0">
          <Link href={catHref("")} className={pill(!filters.category)}>
            Tous
          </Link>
          {tree.map((f) => (
            <Link key={f.id} href={catHref(f.slug)} className={pill(activeFamily?.id === f.id)} aria-current={filters.category === f.slug ? "page" : undefined}>
              {f.name}
            </Link>
          ))}
        </div>
        {activeFamily && activeFamily.children.length > 0 && (
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0">
            <Link href={catHref(activeFamily.slug)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium", filters.category === activeFamily.slug ? "bg-gold text-ink" : "bg-white text-graphite ring-1 ring-border hover:ring-ink")}>
              Toute la famille
            </Link>
            {activeFamily.children.map((c) => (
              <Link
                key={c.id}
                href={catHref(c.slug)}
                aria-current={filters.category === c.slug ? "page" : undefined}
                className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium", filters.category === c.slug ? "bg-gold text-ink" : "bg-white text-graphite ring-1 ring-border hover:ring-ink")}
              >
                {c.name}
              </Link>
            ))}
          </div>
        )}
      </nav>

      <details className="group rounded-2xl border border-border bg-white" open={advanced > 0 || undefined}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-semibold">
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-gold" /> Filtres avancés
            {advanced > 0 && <span className="rounded-full bg-gold px-2 py-0.5 text-xs text-ink">{advanced}</span>}
          </span>
          <span className="text-xs font-normal text-muted-foreground" aria-live="polite">
            {vehicles.length} véhicule{vehicles.length > 1 ? "s" : ""}
          </span>
        </summary>
        <form action={basePath} className="space-y-5 border-t border-border p-5">
          {!lockedCategory && filters.category && <input type="hidden" name="categorie" value={filters.category} />}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className={cn(labelCls, "sm:col-span-2")}>
              Recherche
              <input name="q" defaultValue={filters.q} placeholder="Marque, modèle, usage…" className={selectCls} />
            </label>
            <label className={labelCls}>
              Marque
              <select name="marque" defaultValue={filters.brand} className={selectCls}>
                <option value="">Toutes</option>
                {facets.brands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Prestation
              <select name="prestation" defaultValue={filters.service} className={selectCls}>
                <option value="">Toutes</option>
                {SERVICES.filter((s) => s.value !== "partenariat").map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Passagers
              <select name="places" defaultValue={filters.seats ? String(filters.seats) : ""} className={selectCls}>
                <option value="">Indifférent</option>
                {[2, 4, 5, 7, 9, 14, 20, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} places et plus
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Bagages
              <select name="bagages" defaultValue={filters.luggage ? String(filters.luggage) : ""} className={selectCls}>
                <option value="">Indifférent</option>
                {[2, 3, 4, 6, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} bagages et plus
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Niveau de confort
              <select name="confort" defaultValue={filters.comfort} className={selectCls}>
                <option value="">Indifférent</option>
                {COMFORT_LEVELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label} et plus
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Budget journalier max (FCFA)
              <input name="budget" type="number" min={0} step={5000} defaultValue={filters.budget} placeholder="Ex. 80000" className={selectCls} />
            </label>
            <label className={labelCls}>
              Boîte de vitesses
              <select name="boite" defaultValue={filters.transmission} className={selectCls}>
                <option value="">Indifférent</option>
                {TRANSMISSIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Énergie
              <select name="carburant" defaultValue={filters.fuel} className={selectCls}>
                <option value="">Indifférent</option>
                {FUELS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Année minimum
              <select name="annee" defaultValue={filters.yearMin ? String(filters.yearMin) : ""} className={selectCls}>
                <option value="">Indifférent</option>
                {facets.years.map((y) => (
                  <option key={y} value={y}>
                    {y} et plus récent
                  </option>
                ))}
              </select>
            </label>
            <label className="flex h-11 items-center gap-2.5 self-end rounded-lg border border-input px-3 text-sm">
              <input type="checkbox" name="dispo" value="1" defaultChecked={filters.availableNow} className="size-4 accent-[#C99A32]" />
              Disponible maintenant
            </label>
          </div>
          {features.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-xs font-medium text-muted-foreground">Équipements souhaités</legend>
              <div className="space-y-3">
                {FEATURE_GROUPS.map((g) => {
                  const list = features.filter((f) => f.group === g.value);
                  if (!list.length) return null;
                  return (
                    <div key={g.value} className="flex flex-wrap items-center gap-2">
                      <span className="w-24 shrink-0 text-xs font-semibold text-graphite">{g.label}</span>
                      {list.map((f) => (
                        <label key={f.id} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-input px-3 py-1.5 text-xs has-[:checked]:border-gold has-[:checked]:bg-accent">
                          <input type="checkbox" name="equipement" value={f.slug} defaultChecked={filters.features?.includes(f.slug)} className="size-3.5 accent-[#C99A32]" />
                          {f.name}
                        </label>
                      ))}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {advanced > 0 && (
              <ButtonLink href={basePath + (!lockedCategory && filters.category ? `?categorie=${filters.category}` : "")} variant="ghost" className="h-11">
                Réinitialiser les filtres
              </ButtonLink>
            )}
            <button type="submit" className="h-11 rounded-lg bg-ink px-6 text-sm font-semibold text-gold-light hover:bg-graphite">
              Afficher les véhicules
            </button>
          </div>
        </form>
      </details>

      <h2 className="sr-only">Véhicules</h2>
      {vehicles.length > 0 ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.map((v, i) => (
            <VehicleCard key={v.id} v={v} priority={i < 3} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-white px-6 py-16 text-center">
          <p className="text-lg font-semibold">Aucun véhicule ne correspond à ces critères pour le moment.</p>
          <p className="mt-2 text-sm text-muted-foreground">Élargissez votre recherche ou décrivez votre besoin : nous trouvons la solution adaptée dans notre réseau.</p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <ButtonLink href="/vehicules" variant="outline" className="h-11">
              Voir tous les véhicules
            </ButtonLink>
            <ButtonLink href="/reservation?type=devis" className="h-11">
              Demander un devis
            </ButtonLink>
          </div>
        </div>
      )}
    </div>
  );
}
