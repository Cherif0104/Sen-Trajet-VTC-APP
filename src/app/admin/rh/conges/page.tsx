import Link from "next/link";
import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { Card, DataTable, EmptyState, FilterBar, FilterSelect, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { qOf } from "@/server/queries/admin";
import { employeeOptions } from "@/server/queries/hr";
import { LEAVE_TYPES, REQUEST_STATUSES_HR, leaveTypeLabel } from "@/lib/domain";
import { fdate, isoDayFromNow } from "@/lib/format";
import { LeaveForOther } from "./leave-for-other";

export const metadata = { title: "Congés et absences" };

export default async function LeavesPage({ searchParams }: PageProps<"/admin/rh/conges">) {
  await requirePermission("hr.manage");
  const sp = await searchParams;
  const status = qOf(sp, "statut");
  const type = qOf(sp, "type");
  const today = isoDayFromNow(0);
  const db = await getDb();
  const conds: SQL[] = [];
  if (status) conds.push(eq(schema.leaveRequests.status, status));
  if (type) conds.push(eq(schema.leaveRequests.type, type));
  const [rows, absentToday, options] = await Promise.all([
    db
      .select({ l: schema.leaveRequests, name: schema.employees.fullName })
      .from(schema.leaveRequests)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.leaveRequests.employeeId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(schema.leaveRequests.startDate))
      .limit(300),
    db
      .select({ name: schema.employees.fullName, id: schema.employees.id, endDate: schema.leaveRequests.endDate })
      .from(schema.leaveRequests)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.leaveRequests.employeeId))
      .where(and(eq(schema.leaveRequests.status, "approuve"), lte(schema.leaveRequests.startDate, today), gte(schema.leaveRequests.endDate, today))),
    employeeOptions(),
  ]);
  return (
    <>
      <PageHeader back={{ href: "/admin/rh", label: "Personnel" }} title="Congés et absences" description="Chaque demande est validée par le manager direct de la personne concernée." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 md:grid-cols-3 max-md:[&>*:last-child:nth-child(odd)]:col-span-2">
        <StatCard label="Absents aujourd'hui" value={absentToday.length} hint={absentToday.map((a) => a.name).join(", ") || undefined} />
        <StatCard label="Demandes en attente" value={rows.filter((r) => r.l.status === "en_attente").length} href="/admin/validations" />
        <StatCard label="Jours approuvés (liste affichée)" value={rows.filter((r) => r.l.status === "approuve").reduce((s, r) => s + r.l.days, 0)} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div>
          <FilterBar action="/admin/rh/conges">
            <FilterSelect name="statut" value={status} options={REQUEST_STATUSES_HR.filter((s) => ["en_attente", "approuve", "rejete", "annule"].includes(s.value))} placeholder="Tous les statuts" />
            <FilterSelect name="type" value={type} options={LEAVE_TYPES} placeholder="Tous les types" />
          </FilterBar>
          <DataTable
            columns={[
              { key: "n", label: "Personne" },
              { key: "t", label: "Absence" },
              { key: "p", label: "Période" },
              { key: "s", label: "Statut" },
            ]}
            rows={rows.map(({ l, name }) => ({
              key: l.id,
              cells: {
                n: (
                  <Link href={`/admin/rh/${l.employeeId}`} className="font-medium hover:text-gold">
                    {name}
                  </Link>
                ),
                t: (
                  <span>
                    {leaveTypeLabel(l.type)}
                    {l.reason && <span className="block text-xs text-muted-foreground">{l.reason}</span>}
                  </span>
                ),
                p: (
                  <span className="whitespace-nowrap text-sm">
                    {fdate(l.startDate)} → {fdate(l.endDate)}
                    <span className="block text-xs text-muted-foreground">{l.days} jour(s) calendaires</span>
                  </span>
                ),
                s: <StatusBadge list={REQUEST_STATUSES_HR} value={l.status} />,
              },
            }))}
            empty={<EmptyState title="Aucune demande" text="Les demandes de congé et d'absence apparaîtront ici." />}
          />
        </div>
        <Card title="Saisir une absence" className="h-fit">
          <LeaveForOther options={options} />
        </Card>
      </div>
    </>
  );
}
