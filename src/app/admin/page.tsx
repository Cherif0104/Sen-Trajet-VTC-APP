import Link from "next/link";
import { AlertTriangle, CalendarClock, CarFront, ClipboardList, Inbox, Receipt, Wallet, Wrench } from "lucide-react";
import { MonthlyBars } from "@/components/app/charts";
import { Card, EmptyState, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { dashboardData } from "@/server/queries/admin";
import { billableMissions } from "@/server/billing";
import { todayTasks } from "@/server/queries/today";
import { nextSteps } from "@/server/queries/workflow";
import { TodayCard } from "@/components/app/today-card";
import { docTypeLabel, maintenanceTypeLabel, REQUEST_STATUSES, serviceLabel } from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Tableau de bord" };

export default async function AdminDashboard() {
  const user = await requirePermission("dashboard.view");
  const show = (p: Parameters<typeof can>[1]) => can(user.role, p);
  const [d, billable] = await Promise.all([dashboardData(), show("invoices.manage") ? billableMissions() : Promise.resolve([])]);
  const [tasks, steps] = await Promise.all([todayTasks(user, billable.length), nextSteps(user)]);

  return (
    <>
      <PageHeader
        title={`Bonjour ${user.fullName.split(" ")[0]}`}
        description={tasks.length ? `${tasks.length} point${tasks.length > 1 ? "s" : ""} demande${tasks.length > 1 ? "nt" : ""} votre attention.` : "Rien d'urgent : tout est à jour."}
        actions={show("requests.manage") && <ButtonLink href="/admin/demandes?status=nouvelle">Traiter les nouvelles demandes</ButtonLink>}
      />

      <TodayCard tasks={tasks} />

      {steps.length > 0 && (
        <Card
          title={`Prochaines étapes (${steps.length})`}
          className="mt-6"
          actions={<Link href="/admin/a-traiter" className="text-sm text-gold hover:underline">Tout voir</Link>}
        >
          <ul className="divide-y divide-border">
            {steps.slice(0, 6).map((s) => (
              <li key={s.key}>
                <Link href={s.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-mist/50 md:px-5">
                  <span className="hidden w-24 shrink-0 text-xs font-medium tracking-wide text-muted-foreground uppercase sm:block">{s.group}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.65rem] font-semibold tracking-wide text-gold uppercase sm:hidden">{s.group}</span>
                    <span className="block truncate text-sm font-medium">{s.title}</span>
                    <span className={`block truncate text-xs ${s.late ? "text-red-700" : "text-muted-foreground"}`}>{s.detail}</span>
                  </span>
                  <span className="hidden shrink-0 text-sm text-gold sm:inline">{s.cta} →</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {show("requests.manage") && (
          <>
            <StatCard label="Nouvelles demandes" value={d.kpi.newRequests} href="/admin/demandes?status=nouvelle" icon={<ClipboardList className="size-4 text-gold" />} />
            <StatCard label="Demandes en cours de traitement" value={d.kpi.openRequests} href="/admin/demandes" icon={<Inbox className="size-4 text-gold" />} />
          </>
        )}
        {show("missions.manage") && <StatCard label="Missions planifiées à venir" value={d.kpi.upcomingMissions} href="/admin/missions" icon={<CalendarClock className="size-4 text-gold" />} />}
        {show("vehicles.manage") && (
          <StatCard
            label="Véhicules opérationnels"
            value={d.kpi.vehiclesOps}
            hint={d.kpi.vehiclesMaint ? `${d.kpi.vehiclesMaint} en maintenance, à inspecter ou immobilisé(s)` : undefined}
            href="/admin/vehicules"
            icon={<CarFront className="size-4 text-gold" />}
          />
        )}
        {show("finance.manage") && <StatCard label="Encaissé ce mois-ci" value={fcfa(d.kpi.monthIn)} href="/admin/finances" icon={<Wallet className="size-4 text-gold" />} />}
        {show("invoices.manage") && (
          <StatCard label="Reste à encaisser" value={fcfa(d.kpi.unpaidAmount)} hint={`${d.kpi.unpaidCount} facture(s) ouverte(s)`} href="/admin/factures?status=emise" icon={<Receipt className="size-4 text-gold" />} />
        )}
        {show("invoices.manage") && (
          <StatCard
            label="Prestations à facturer"
            value={billable.length}
            hint={billable.length ? "Terminées, sans facture : facturez-les en un clic" : "Tout est facturé"}
            href="/admin/factures"
            icon={<Receipt className="size-4 text-gold" />}
          />
        )}
        {show("owners.manage") && <StatCard label="Soumissions propriétaires à traiter" value={d.kpi.pendingSubs} href="/admin/proprietaires/soumissions" icon={<CarFront className="size-4 text-gold" />} />}
        {show("messages.manage") && <StatCard label="Messages non lus" value={d.kpi.unreadMsgs} href="/admin/messages" icon={<Inbox className="size-4 text-gold" />} />}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        {show("requests.manage") && (
          <Card title="Demandes reçues (6 derniers mois)">
            <MonthlyBars
              data={d.requestsByMonth}
              series={[
                { key: "reservations", label: "Réservations", color: "#C99A32" },
                { key: "devis", label: "Demandes de devis", color: "#252525" },
              ]}
            />
          </Card>
        )}
        {show("finance.manage") && (
          <Card title="Encaissements et sorties (FCFA)">
            <MonthlyBars
              money
              data={d.financeByMonth}
              series={[
                { key: "encaissements", label: "Encaissements", color: "#C99A32" },
                { key: "sorties", label: "Dépenses et reversements", color: "#252525" },
              ]}
            />
          </Card>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        {show("requests.manage") && (
          <Card title="Dernières demandes" className="xl:col-span-2" actions={<Link href="/admin/demandes" className="text-sm text-gold hover:underline">Tout voir</Link>}>
            {d.latest.length === 0 ? (
              <EmptyState title="Aucune demande pour le moment" text="Les demandes envoyées depuis le site apparaîtront ici." />
            ) : (
              <ul className="-my-2 divide-y divide-border">
                {d.latest.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/demandes/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-gold">
                      <span className="min-w-0">
                        <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">{r.reference}</span>
                        <span className="block truncate text-sm font-medium">
                          {r.companyName ? `${r.companyName} · ` : ""}
                          {r.contactName} — {serviceLabel(r.serviceType)}
                        </span>
                      </span>
                      <span className="flex items-center gap-3 text-xs text-muted-foreground">
                        {fdatetime(r.createdAt)}
                        <StatusBadge list={REQUEST_STATUSES} value={r.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {show("missions.manage") && (
          <Card title="Prochaines missions">
            {d.nextMissions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune mission planifiée.</p>
            ) : (
              <ul className="space-y-3">
                {d.nextMissions.map((m) => (
                  <li key={m.id}>
                    <Link href={`/admin/missions/${m.id}`} className="block rounded-lg border border-border p-3 hover:border-gold">
                      <p className="text-sm font-semibold">{fdatetime(m.startAt)}</p>
                      <p className="truncate text-xs text-muted-foreground">{[m.pickup, m.destination].filter(Boolean).join(" → ") || m.reference}</p>
                      <p className="text-xs">{m.driver ?? "Chauffeur à affecter"}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {((show("suppliers.manage") && d.payablesDue.length > 0) || (show("vehicles.manage") && d.vehicleAlerts.length > 0)) && (
        <Card title="Échéances de contrats et documents véhicules" className="mt-6">
          <ul className="grid gap-3 md:grid-cols-2">
            {show("suppliers.manage") &&
              d.payablesDue.map((p) => (
                <li key={p.id} className="flex items-start gap-3 rounded-lg border border-border p-3">
                  <Wallet className="mt-0.5 size-4 shrink-0 text-gold" />
                  <Link href={p.supplierId ? `/admin/fournisseurs/${p.supplierId}` : `/admin/contrats/${p.contractId}`} className="text-sm hover:text-gold">
                    <span className="font-medium">{p.label}</span> — {p.supplier} · {fcfa(p.amount)}
                    <span className={`block text-xs ${p.dueDate < d.today ? "text-red-600" : "text-muted-foreground"}`}>
                      {p.dueDate < d.today ? "En retard depuis le " : "À payer le "}
                      {fdate(p.dueDate)}
                    </span>
                  </Link>
                </li>
              ))}
            {show("vehicles.manage") &&
              d.vehicleAlerts.map((a) => (
                <li key={a.id} className="flex items-start gap-3 rounded-lg border border-border p-3">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                  <Link href={`/admin/vehicules/${a.vehicleId}`} className="text-sm hover:text-gold">
                    <span className="font-medium">{a.label}</span>
                    <span className={`block text-xs ${a.expired ? "text-red-600" : "text-muted-foreground"}`}>
                      {a.date ? `${a.expired ? "Expirée le" : "Expire le"} ${fdate(a.date)}` : "À compléter dans la fiche véhicule"}
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </Card>
      )}

      {show("hr.manage") && d.hrAlerts.length > 0 && (
        <Card title="Ressources humaines : échéances sous 30 jours" className="mt-6">
          <ul className="grid gap-3 md:grid-cols-2">
            {d.hrAlerts.map((a) => (
              <li key={a.id} className="flex items-start gap-3 rounded-lg border border-border p-3">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <Link href={`/admin/rh/${a.employeeId}`} className="text-sm hover:text-gold">
                  <span className="font-medium">{a.label}</span>
                  <span className={`block text-xs ${a.expired ? "text-red-600" : "text-muted-foreground"}`}>
                    {a.expired ? "Dépassé depuis le" : "Le"} {fdate(a.date)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(show("maintenance.manage") || show("owners.manage")) && (
        <Card title="Rappels (échéances sous 15 jours ou dépassées)" className="mt-6">
          {d.maint.length === 0 && d.docs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune échéance proche.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {d.maint.map((m) => (
                <li key={m.id} className="flex items-start gap-3 rounded-lg border border-border p-3">
                  <Wrench className="mt-0.5 size-4 shrink-0 text-gold" />
                  <Link href="/admin/maintenance" className="text-sm hover:text-gold">
                    <span className="font-medium">{maintenanceTypeLabel(m.type)}</span> — {m.brand} {m.model}
                    {m.plate ? ` (${m.plate})` : ""}
                    <span className={`block text-xs ${m.scheduledDate && m.scheduledDate < d.today ? "text-red-600" : "text-muted-foreground"}`}>
                      {m.scheduledDate && m.scheduledDate < d.today ? "En retard depuis le " : "Prévu le "}
                      {fdate(m.scheduledDate)}
                    </span>
                  </Link>
                </li>
              ))}
              {d.docs.map((doc) => (
                <li key={doc.id} className="flex items-start gap-3 rounded-lg border border-border p-3">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                  <span className="text-sm">
                    <span className="font-medium">{docTypeLabel(doc.docType)}</span> arrive à expiration
                    <span className={`block text-xs ${doc.expiresAt && doc.expiresAt < d.today ? "text-red-600" : "text-muted-foreground"}`}>
                      {doc.expiresAt && doc.expiresAt < d.today ? "Expiré le " : "Expire le "}
                      {fdate(doc.expiresAt)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
