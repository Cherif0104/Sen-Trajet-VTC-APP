import Link from "next/link";
import { PeriodFilter } from "@/components/app/period-filter";
import { Card, EmptyState, PageHeader, StatCard } from "@/components/app/ui";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { can } from "@/lib/permissions";
import { closedMissionResults } from "@/server/missions";
import { periodOf } from "@/server/queries/finance";
import { expenseCategoryLabel, missionKindLabel } from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";

export const metadata = { title: "Rentabilité de l'exploitation" };

type Row = Awaited<ReturnType<typeof closedMissionResults>>[number];
type Group = { key: string; label: string; href?: string; count: number; km: number; revenue: number; cost: number; net: number };

function group(rows: Row[], keyOf: (r: Row) => string | null, labelOf: (r: Row) => string, hrefOf?: (r: Row) => string | undefined): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const key = keyOf(r);
    if (!key) continue;
    const g = map.get(key) ?? { key, label: labelOf(r), href: hrefOf?.(r), count: 0, km: 0, revenue: 0, cost: 0, net: 0 };
    g.count += 1;
    g.km += r.km ?? 0;
    g.revenue += r.result.revenue;
    g.cost += r.result.cost;
    g.net += r.result.net;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.net - a.net);
}

function GroupTable({ rows, unit }: { rows: Group[]; unit: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Aucune donnée sur la période.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-2 pr-3 font-medium">{unit}</th>
            <th className="py-2 pr-3 text-right font-medium">Missions</th>
            <th className="py-2 pr-3 text-right font-medium">Km</th>
            <th className="py-2 pr-3 text-right font-medium">Recettes</th>
            <th className="py-2 pr-3 text-right font-medium">Dépenses</th>
            <th className="py-2 pr-3 text-right font-medium">Résultat</th>
            <th className="py-2 text-right font-medium">Marge</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((g) => (
            <tr key={g.key}>
              <td className="py-2 pr-3">{g.href ? <Link href={g.href} className="hover:text-gold">{g.label}</Link> : g.label}</td>
              <td className="py-2 pr-3 text-right">{g.count}</td>
              <td className="py-2 pr-3 text-right">{g.km || "—"}</td>
              <td className="py-2 pr-3 text-right">{fcfa(g.revenue)}</td>
              <td className="py-2 pr-3 text-right">{fcfa(g.cost)}</td>
              <td className={`py-2 pr-3 text-right font-medium ${g.net < 0 ? "text-red-700" : ""}`}>{fcfa(g.net)}</td>
              <td className="py-2 text-right">{g.revenue > 0 ? `${Math.round((g.net / g.revenue) * 100)} %` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ProfitabilityPage({ searchParams }: PageProps<"/admin/rentabilite">) {
  const user = await requireUser();
  if (!can(user.role, "reports.view") && !can(user.role, "missions.manage")) redirect("/acces-refuse");
  const sp = await searchParams;
  const period = periodOf(sp);
  const rows = await closedMissionResults(period);
  const revenue = rows.reduce((s, r) => s + r.result.revenue, 0);
  const cost = rows.reduce((s, r) => s + r.result.cost, 0);
  const unproven = rows.reduce((s, r) => s + r.result.unproven, 0);
  const km = rows.reduce((s, r) => s + (r.km ?? 0), 0);
  const net = revenue - cost;
  const deficits = rows.filter((r) => r.result.net < 0);
  const byCategory = new Map<string, number>();
  for (const r of rows) for (const [c, v] of Object.entries(r.result.byExpense)) byCategory.set(c, (byCategory.get(c) ?? 0) + v);
  const categories = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader
        title="Rentabilité de l'exploitation"
        description={`Calculée à partir des missions clôturées entre le ${fdate(period.from)} et le ${fdate(period.to)} : recettes saisies moins dépenses rattachées (les dépenses rejetées sont exclues).`}
      />
      <PeriodFilter action="/admin/rentabilite" from={period.from} to={period.to} />
      {rows.length === 0 ? (
        <EmptyState title="Aucune mission clôturée sur la période" text="Saisissez les recettes et dépenses de chaque mission puis clôturez-la : son bilan apparaîtra ici." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
            <StatCard label="Missions clôturées" value={rows.length} hint={km ? `${km.toLocaleString("fr-FR")} km parcourus` : undefined} />
            <StatCard label="Recettes" value={fcfa(revenue)} />
            <StatCard label="Dépenses" value={fcfa(cost)} hint={unproven ? `dont ${fcfa(unproven)} sans justificatif` : undefined} />
            <StatCard label="Résultat" value={fcfa(net)} hint={revenue ? `Marge ${Math.round((net / revenue) * 100)} %${km ? ` · coût ${fcfa(Math.round(cost / km))} / km` : ""}` : undefined} />
          </div>

          {deficits.length > 0 && (
            <Card title={`Trajets déficitaires (${deficits.length})`} className="mt-6">
              <ul className="divide-y divide-border text-sm">
                {deficits.map((r) => {
                  const top = Object.entries(r.result.byExpense).sort((a, b) => b[1] - a[1])[0];
                  return (
                    <li key={r.mission.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <Link href={`/admin/missions/${r.mission.id}`} className="hover:text-gold">
                        <span className="font-medium">{[r.mission.pickup, r.mission.destination].filter(Boolean).join(" → ") || r.mission.reference}</span>
                        <span className="block text-xs text-muted-foreground">
                          {r.mission.reference} · {fdatetime(r.mission.startAt)} · {r.vehicle ?? "—"}
                          {top ? ` · premier poste : ${expenseCategoryLabel(top[0])} (${fcfa(top[1])})` : ""}
                        </span>
                      </Link>
                      <span className="font-medium text-red-700">{fcfa(r.result.net)}</span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <Card title="Par trajet">
              <GroupTable unit="Trajet" rows={group(rows, (r) => (r.mission.pickup && r.mission.destination ? r.route : null), (r) => `${r.mission.pickup} → ${r.mission.destination}`)} />
            </Card>
            <Card title="Par véhicule">
              <GroupTable unit="Véhicule" rows={group(rows, (r) => r.mission.vehicleId, (r) => r.vehicle ?? "—", (r) => (r.mission.vehicleId ? `/admin/vehicules/${r.mission.vehicleId}` : undefined))} />
            </Card>
            <Card title="Par chauffeur">
              <GroupTable unit="Chauffeur" rows={group(rows, (r) => r.mission.driverId, (r) => r.driver ?? "—", (r) => (r.mission.driverId ? `/admin/chauffeurs/${r.mission.driverId}` : undefined))} />
            </Card>
            <Card title="Par type d'exploitation">
              <GroupTable unit="Type" rows={group(rows, (r) => r.mission.kind, (r) => missionKindLabel(r.mission.kind))} />
            </Card>
          </div>

          <Card title="Postes de dépenses des missions" className="mt-6">
            <ul className="space-y-2 text-sm">
              {categories.map(([c, v]) => (
                <li key={c}>
                  <div className="flex justify-between">
                    <span>{expenseCategoryLabel(c)}</span>
                    <span className="font-medium">
                      {fcfa(v)} <span className="text-xs text-muted-foreground">({revenue ? Math.round((v / revenue) * 100) : 0} % des recettes)</span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-mist">
                    <div className="h-full rounded-full bg-gold" style={{ width: `${Math.round((v / Math.max(1, cost)) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
