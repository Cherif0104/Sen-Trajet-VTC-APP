import { and, asc, desc, eq, gte, inArray, isNull, lt, or, type SQL } from "drizzle-orm";
import { DataTable, EmptyState, FilterBar, FilterSelect, PageHeader, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { qOf } from "@/server/queries/admin";
import { MISSION_KINDS, MISSION_STATUSES } from "@/lib/domain";
import { fcfa, fdatetime, hoursAgo } from "@/lib/format";
import { Badge } from "@/components/app/ui";

export const metadata = { title: "Missions" };

const WHEN = [
  { value: "avenir", label: "À venir" },
  { value: "passees", label: "Passées" },
  { value: "a_cloturer", label: "Finies, à clôturer" },
];

export default async function AdminMissions({ searchParams }: PageProps<"/admin/missions">) {
  await requirePermission("missions.manage");
  const sp = await searchParams;
  const status = qOf(sp, "status");
  const when = qOf(sp, "when") || "avenir";
  const kind = qOf(sp, "type");
  const db = await getDb();
  const conds: SQL[] = [];
  if (status) conds.push(eq(schema.missions.status, status));
  if (kind) conds.push(eq(schema.missions.kind, kind));
  const now = hoursAgo(12);
  if (when === "a_cloturer") {
    const startOfDay = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    conds.push(
      and(
        inArray(schema.missions.status, ["planifiee", "en_cours", "terminee"]),
        isNull(schema.missions.closedAt),
        or(lt(schema.missions.endAt, new Date()), and(isNull(schema.missions.endAt), lt(schema.missions.startAt, startOfDay))),
      )!,
    );
  }
  else conds.push(when === "passees" ? lt(schema.missions.startAt, now) : gte(schema.missions.startAt, now));
  const rows = await db
    .select({
      m: schema.missions,
      driver: schema.drivers.fullName,
      brand: schema.vehicles.brand,
      model: schema.vehicles.model,
      customer: schema.customers.fullName,
      company: schema.customers.companyName,
    })
    .from(schema.missions)
    .leftJoin(schema.drivers, eq(schema.drivers.id, schema.missions.driverId))
    .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.missions.vehicleId))
    .leftJoin(schema.customers, eq(schema.customers.id, schema.missions.customerId))
    .where(and(...conds))
    .orderBy(when === "passees" ? desc(schema.missions.startAt) : asc(schema.missions.startAt))
    .limit(200);
  const ids = rows.map((r) => r.m.id);
  const [revs, exps] = ids.length
    ? await Promise.all([
        db.select({ id: schema.missionRevenues.missionId, amount: schema.missionRevenues.amount }).from(schema.missionRevenues).where(inArray(schema.missionRevenues.missionId, ids)),
        db.select({ id: schema.expenses.missionId, amount: schema.expenses.amountTtc, status: schema.expenses.status }).from(schema.expenses).where(inArray(schema.expenses.missionId, ids)),
      ])
    : [[], []];
  const netOf = (id: string) => {
    const r = revs.filter((x) => x.id === id).reduce((s, x) => s + x.amount, 0);
    const e = exps.filter((x) => x.id === id && x.status !== "rejetee").reduce((s, x) => s + x.amount, 0);
    return r || e ? r - e : null;
  };

  return (
    <>
      <PageHeader title="Missions" description="Planning des prestations, affectation des véhicules et chauffeurs." actions={
          <>
            <ButtonLink href="/admin/missions/nouvelle?type=voyage_commercial" variant="outline">
              Ouvrir un voyage commercial
            </ButtonLink>
            <ButtonLink href="/admin/missions/nouvelle">Nouvelle mission</ButtonLink>
          </>
        }
      />
      <FilterBar action="/admin/missions" placeholder="">
        <FilterSelect name="when" value={when} options={WHEN} placeholder="Toutes" />
        <FilterSelect name="type" value={kind} options={MISSION_KINDS} placeholder="Tous les types" />
        <FilterSelect name="status" value={status} options={MISSION_STATUSES} placeholder="Tous les statuts" />
      </FilterBar>
      <DataTable
        columns={[
          { key: "d", label: "Date" },
          { key: "c", label: "Client" },
          { key: "i", label: "Itinéraire" },
          { key: "v", label: "Véhicule" },
          { key: "dr", label: "Chauffeur" },
          { key: "s", label: "Statut" },
          { key: "r", label: "Résultat" },
        ]}
        rows={rows.map(({ m, driver, brand, model, customer, company }) => ({
          key: m.id,
          href: `/admin/missions/${m.id}`,
          cells: {
            d: (
              <span>
                {fdatetime(m.startAt)}
                <span className="block font-mono text-xs text-muted-foreground">{m.reference}</span>
              </span>
            ),
            c: (
              <span>
                {company ?? customer ?? "—"}
                <span className="block text-xs text-muted-foreground">{MISSION_KINDS.find((k) => k.value === m.kind)?.label}</span>
              </span>
            ),
            i: [m.pickup, m.destination].filter(Boolean).join(" → ") || "—",
            v: brand ? `${brand} ${model}` : <span className="text-amber-700">À affecter</span>,
            dr: driver ?? <span className="text-amber-700">À affecter</span>,
            s: (
              <span className="flex flex-col items-start gap-1">
                <StatusBadge list={MISSION_STATUSES} value={m.status} />
                {m.status === "terminee" && !m.closedAt && <Badge tone="warning">À clôturer</Badge>}
              </span>
            ),
            r: (() => {
              const n = netOf(m.id);
              return n === null ? "—" : <span className={n < 0 ? "font-medium text-red-700" : "font-medium"}>{fcfa(n)}</span>;
            })(),
          },
        }))}
        empty={<EmptyState title="Aucune mission" text="Planifiez une mission depuis une demande confirmée ou directement." />}
      />
    </>
  );
}
