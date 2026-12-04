import Link from "next/link";
import { and, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { Eye, FileText, Percent, Star } from "lucide-react";
import { Card, DataTable, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { AVAILABILITY } from "@/lib/catalog";
import { PUBLICATION_STATUSES, RESERVATION_STATUSES } from "@/lib/domain";
import { isoDayFromNow, num } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth";
import { availabilityFor } from "@/server/availability";
import { getDb, schema } from "@/server/db";

export const metadata = { title: "Statistiques du catalogue" };

const PERIODS = [7, 30, 90, 365];
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1).replace(".", ",")} %` : "—");

export default async function CatalogStatsPage({ searchParams }: PageProps<"/admin/catalogue">) {
  await requirePermission("catalog.stats");
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.jours)) ? Number(sp.jours) : 30;
  const sinceDay = isoDayFromNow(-days);
  const since = new Date(`${sinceDay}T00:00:00Z`);
  const db = await getDb();
  const v = schema.vehicles;
  const [vehicles, views, reqs, reviews, catViews, categories] = await Promise.all([
    db.select({ id: v.id, brand: v.brand, model: v.model, slug: v.slug, publicationStatus: v.publicationStatus, commercialStatus: v.commercialStatus, technicalStatus: v.technicalStatus, availableFrom: v.availableFrom }).from(v).where(ne(v.publicationStatus, "archive")),
    db
      .select({ key: schema.catalogViews.key, n: sql<number>`sum(${schema.catalogViews.views})::int` })
      .from(schema.catalogViews)
      .where(and(eq(schema.catalogViews.kind, "vehicle"), gte(schema.catalogViews.day, sinceDay)))
      .groupBy(schema.catalogViews.key),
    db
      .select({
        vehicleId: schema.requests.vehicleId,
        n: sql<number>`count(*)::int`,
        won: sql<number>`count(*) filter (where ${inArray(schema.requests.status, RESERVATION_STATUSES)})::int`,
      })
      .from(schema.requests)
      .where(and(isNotNull(schema.requests.vehicleId), gte(schema.requests.createdAt, since)))
      .groupBy(schema.requests.vehicleId),
    db
      .select({
        vehicleId: schema.vehicleReviews.vehicleId,
        n: sql<number>`count(*) filter (where ${schema.vehicleReviews.status} = 'publie')::int`,
        avg: sql<number | null>`round(avg(${schema.vehicleReviews.vehicleRating}) filter (where ${schema.vehicleReviews.status} = 'publie')::numeric, 1)::float`,
        pending: sql<number>`count(*) filter (where ${schema.vehicleReviews.status} = 'en_attente')::int`,
      })
      .from(schema.vehicleReviews)
      .groupBy(schema.vehicleReviews.vehicleId),
    db
      .select({ key: schema.catalogViews.key, n: sql<number>`sum(${schema.catalogViews.views})::int` })
      .from(schema.catalogViews)
      .where(and(eq(schema.catalogViews.kind, "category"), gte(schema.catalogViews.day, sinceDay)))
      .groupBy(schema.catalogViews.key),
    db.select({ id: schema.categories.id, name: schema.categories.name }).from(schema.categories),
  ]);
  const avail = await availabilityFor(vehicles);
  const stats = vehicles
    .map((x) => {
      const views_ = views.find((w) => w.key === x.id)?.n ?? 0;
      const r = reqs.find((w) => w.vehicleId === x.id);
      const rv = reviews.find((w) => w.vehicleId === x.id);
      return { ...x, views: views_, requests: r?.n ?? 0, won: r?.won ?? 0, rating: rv?.avg ?? null, ratingCount: rv?.n ?? 0, pending: rv?.pending ?? 0, availability: avail.get(x.id) ?? "sur_reservation" };
    })
    .sort((a, b) => b.views - a.views || b.requests - a.requests);
  const totalViews = stats.reduce((s, x) => s + x.views, 0);
  const totalReq = stats.reduce((s, x) => s + x.requests, 0);
  const totalWon = stats.reduce((s, x) => s + x.won, 0);
  const rated = reviews.filter((r) => r.n > 0);
  const ratingCount = rated.reduce((s, r) => s + r.n, 0);
  const avgRating = ratingCount ? rated.reduce((s, r) => s + (r.avg ?? 0) * r.n, 0) / ratingCount : null;
  const top = stats.filter((s) => s.views > 0).slice(0, 5);
  const maxViews = Math.max(1, ...top.map((t) => t.views));
  const toValidate = stats.filter((s) => s.publicationStatus === "a_valider");
  const topCats = catViews
    .map((c) => ({ ...c, name: categories.find((x) => x.id === c.key)?.name ?? "Catégorie supprimée" }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 6);

  return (
    <>
      <PageHeader
        title="Statistiques du catalogue"
        description="Consultations des fiches (comptage anonyme, robots exclus), demandes reçues par véhicule et conversion. Les chiffres démarrent à la mise en service du suivi."
        actions={
          <div className="flex gap-1 rounded-lg border border-border bg-white p-1">
            {PERIODS.map((p) => (
              <Link key={p} href={`/admin/catalogue?jours=${p}`} className={cn("rounded-md px-3 py-1.5 text-xs font-medium", p === days ? "bg-ink text-gold-light" : "hover:bg-mist")}>
                {p === 365 ? "1 an" : `${p} j`}
              </Link>
            ))}
          </div>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Consultations de fiches" value={num(totalViews)} hint={`${days} derniers jours`} icon={<Eye className="size-4 text-gold" />} />
        <StatCard label="Demandes liées à un véhicule" value={num(totalReq)} hint={`dont ${num(totalWon)} acceptées ou confirmées`} href="/admin/demandes" icon={<FileText className="size-4 text-gold" />} />
        <StatCard label="Taux de demande" value={pct(totalReq, totalViews)} hint={`Réservations : ${pct(totalWon, totalReq)} des demandes`} icon={<Percent className="size-4 text-gold" />} />
        <StatCard
          label="Note moyenne des véhicules"
          value={avgRating ? `${avgRating.toFixed(1).replace(".", ",")} / 5` : "—"}
          hint={ratingCount ? `${ratingCount} avis publiés` : "Aucun avis publié"}
          href="/admin/avis"
          icon={<Star className="size-4 text-gold" />}
        />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <Card title="Véhicules les plus consultés" className="xl:col-span-2">
          {top.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune consultation enregistrée sur la période.</p>
          ) : (
            <ul className="space-y-3">
              {top.map((t) => (
                <li key={t.id} className="text-sm">
                  <div className="mb-1 flex justify-between gap-3">
                    <Link href={`/admin/vehicules/${t.id}`} className="font-medium hover:text-gold">
                      {t.brand} {t.model}
                    </Link>
                    <span className="text-muted-foreground">
                      {num(t.views)} vues · {t.requests} demande{t.requests > 1 ? "s" : ""}
                    </span>
                  </div>
                  <span className="block h-2 overflow-hidden rounded-full bg-mist">
                    <span className="block h-full rounded-full bg-gold" style={{ width: `${(t.views / maxViews) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Catégories consultées">
          {topCats.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune consultation de page catégorie sur la période.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {topCats.map((c) => (
                <li key={c.key} className="flex justify-between gap-3">
                  <span>{c.name}</span>
                  <span className="text-muted-foreground">{num(c.n)}</span>
                </li>
              ))}
            </ul>
          )}
          {toValidate.length > 0 && (
            <div className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              {toValidate.length} véhicule{toValidate.length > 1 ? "s" : ""} en attente de validation :{" "}
              {toValidate.map((t, i) => (
                <span key={t.id}>
                  {i > 0 && ", "}
                  <Link href={`/admin/vehicules/${t.id}`} className="font-medium underline-offset-2 hover:underline">
                    {t.brand} {t.model}
                  </Link>
                </span>
              ))}
            </div>
          )}
        </Card>
      </div>
      <DataTable
        columns={[
          { key: "v", label: "Véhicule" },
          { key: "views", label: "Vues", className: "text-right" },
          { key: "req", label: "Demandes", className: "text-right" },
          { key: "conv", label: "Taux de demande", className: "text-right" },
          { key: "won", label: "Réservations", className: "text-right" },
          { key: "rating", label: "Note" },
          { key: "avail", label: "Disponibilité", mobile: false },
          { key: "pub", label: "Site", mobile: false },
        ]}
        rows={stats.map((s) => ({
          key: s.id,
          href: `/admin/vehicules/${s.id}`,
          cells: {
            v: `${s.brand} ${s.model}`,
            views: num(s.views),
            req: num(s.requests),
            conv: pct(s.requests, s.views),
            won: num(s.won),
            rating: s.ratingCount ? `${s.rating?.toFixed(1).replace(".", ",")} (${s.ratingCount})` : s.pending ? `${s.pending} à modérer` : "Nouveau",
            avail: AVAILABILITY.find((a) => a.value === s.availability)?.label,
            pub: <StatusBadge list={PUBLICATION_STATUSES} value={s.publicationStatus} />,
          },
        }))}
      />
    </>
  );
}
