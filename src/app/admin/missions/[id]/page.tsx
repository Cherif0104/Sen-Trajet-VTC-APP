import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { MissionForm } from "@/components/app/mission-form";
import { MissionBalance, MissionOperations } from "@/components/app/mission-operations";
import { ParcelForm } from "@/components/app/parcel-forms";
import { ParcelList } from "@/components/app/parcel-list";
import { CloseMissionForm } from "@/components/app/mission-ops-forms";
import { Badge, Card, KeyValues, PageHeader, StatusBadge } from "@/components/app/ui";
import { NextStep } from "@/components/app/next-step";
import { requirePermission } from "@/server/auth";
import { invoiceOfMission } from "@/server/billing";
import { RelatedLinks } from "@/components/app/related-links";
import { SuperAdminBar } from "@/components/app/super-admin-bar";
import { can } from "@/lib/permissions";
import { getDb, schema } from "@/server/db";
import { closedMissionResults, kmOf, missionOperations, missionParcels } from "@/server/missions";
import { customerOptions, driverOptions, serviceContractOptions, vehicleOptions } from "@/server/queries/admin";
import { MISSION_KINDS, MISSION_STATUSES } from "@/lib/domain";
import { missionResult, routeKey } from "@/lib/mission-result";
import { fcfa, fdate, fdatetime } from "@/lib/format";

export default async function MissionDetail({ params }: PageProps<"/admin/missions/[id]">) {
  const user = await requirePermission("missions.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [m] = await db.select().from(schema.missions).where(eq(schema.missions.id, id)).limit(1);
  if (!m) notFound();
  const [customers, vehicles, drivers, contracts, ops, r, closer, contract, parcels, invoice] = await Promise.all([
    customerOptions(),
    vehicleOptions(true),
    driverOptions(),
    serviceContractOptions(),
    missionOperations(m.id),
    m.requestId ? db.select({ id: schema.requests.id, reference: schema.requests.reference }).from(schema.requests).where(eq(schema.requests.id, m.requestId)).then((x) => x[0]) : undefined,
    m.closedBy ? db.select({ fullName: schema.users.fullName }).from(schema.users).where(eq(schema.users.id, m.closedBy)).then((x) => x[0]) : undefined,
    m.contractId ? db.select({ id: schema.contracts.id, number: schema.contracts.number }).from(schema.contracts).where(eq(schema.contracts.id, m.contractId)).then((x) => x[0]) : undefined,
    missionParcels(m.id),
    invoiceOfMission(db, m),
  ]);
  const [cust, drv, veh] = await Promise.all([
    m.customerId ? db.select({ id: schema.customers.id, fullName: schema.customers.fullName, companyName: schema.customers.companyName, phone: schema.customers.phone }).from(schema.customers).where(eq(schema.customers.id, m.customerId)).then((x) => x[0]) : undefined,
    m.driverId ? db.select({ id: schema.drivers.id, fullName: schema.drivers.fullName, phone: schema.drivers.phone }).from(schema.drivers).where(eq(schema.drivers.id, m.driverId)).then((x) => x[0]) : undefined,
    m.vehicleId ? db.select({ id: schema.vehicles.id, brand: schema.vehicles.brand, model: schema.vehicles.model, plate: schema.vehicles.plate }).from(schema.vehicles).where(eq(schema.vehicles.id, m.vehicleId)).then((x) => x[0]) : undefined,
  ]);
  const allow = (p: Parameters<typeof can>[1]) => can(user.role, p);
  const km = kmOf(m);
  const open = !m.closedAt && m.status !== "annulee";
  const route = routeKey(m.pickup, m.destination);
  const similar = m.pickup && m.destination ? (await closedMissionResults({ kind: m.kind })).filter((x) => x.route === route && x.mission.id !== m.id).slice(0, 5) : [];
  const current = missionResult(ops.revenues, ops.expenses.map((x) => x.e), km);
  const avgNet = similar.length ? Math.round(similar.reduce((s, x) => s + x.result.net, 0) / similar.length) : null;

  return (
    <>
      {can(user.role, "data.correct") && <SuperAdminBar type="mission" id={m.id} what={`la mission ${m.reference} avec ses recettes, dépenses et colis`} reopen={m.status === "terminee"} />}
      <PageHeader
        back={{ href: "/admin/missions", label: "Missions" }}
        title={`${[m.pickup, m.destination].filter(Boolean).join(" → ") || "Mission"} · ${m.reference}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge list={MISSION_KINDS} value={m.kind} />
            <StatusBadge list={MISSION_STATUSES} value={m.status} />
            {m.closedAt ? <Badge tone="muted">Clôturée le {fdate(m.closedAt)}</Badge> : m.status === "terminee" && <Badge tone="warning">À clôturer</Badge>}
            {r && (
              <Link href={`/admin/demandes/${r.id}`} className="text-gold hover:underline">
                Demande {r.reference}
              </Link>
            )}
            {contract && (
              <Link href={`/admin/contrats/${contract.id}`} className="text-gold hover:underline">
                Contrat {contract.number}
              </Link>
            )}
            {invoice ? (
              <Link href={`/admin/factures/${invoice.id}`} className="text-gold hover:underline">
                Facture {invoice.number}
              </Link>
            ) : (
              m.status === "terminee" &&
              can(user.role, "invoices.manage") && (
                <Link href={`/admin/factures?facturer=${m.id}`} className="rounded-md bg-gold px-2 py-0.5 text-xs font-semibold text-graphite">
                  Facturer cette prestation
                </Link>
              )
            )}
            {km !== null && <span>· {km} km parcourus</span>}
          </span>
        }
      />
      <NextStep user={user} id={id} self={`/admin/missions/${id}`} />

      <RelatedLinks
        items={[
          { label: "Client", value: cust ? (cust.companyName ?? cust.fullName) : "", href: cust && allow("customers.manage") ? `/admin/clients/${cust.id}` : null, phone: cust?.phone },
          { label: "Chauffeur", value: drv?.fullName ?? "", href: drv && allow("drivers.manage") ? `/admin/chauffeurs/${drv.id}` : null, phone: drv?.phone },
          { label: "Véhicule", value: veh ? `${veh.brand} ${veh.model}${veh.plate ? ` · ${veh.plate}` : ""}` : "", href: veh && allow("vehicles.manage") ? `/admin/vehicules/${veh.id}` : null },
          { label: "Prévu", value: [fdatetime(m.startAt), m.endAt ? fdatetime(m.endAt) : null].filter(Boolean).join(" → ") },
        ]}
      />

      <Card title="Bilan du trajet" className="mb-6">
        <MissionBalance ops={ops} km={km} expected={m.expectedRevenue} />
        {similar.length > 0 && (
          <div className="mt-5 rounded-xl border border-border p-4 text-sm">
            <p className="font-medium">Comparaison avec les {similar.length} dernier(s) trajet(s) identique(s) clôturé(s)</p>
            <p className="mt-1 text-muted-foreground">
              Résultat moyen : {fcfa(avgNet ?? 0)}.{" "}
              {m.closedAt || ops.revenues.length > 0
                ? current.net >= (avgNet ?? 0)
                  ? `Ce trajet fait mieux de ${fcfa(current.net - (avgNet ?? 0))}.`
                  : `Ce trajet fait moins bien de ${fcfa((avgNet ?? 0) - current.net)}.`
                : ""}
            </p>
            <ul className="mt-3 divide-y divide-border">
              {similar.map((x) => (
                <li key={x.mission.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <Link href={`/admin/missions/${x.mission.id}`} className="hover:text-gold">
                    {x.mission.reference} · {fdatetime(x.mission.startAt)}
                  </Link>
                  <span>
                    {fcfa(x.result.revenue)} − {fcfa(x.result.cost)} = <strong className={x.result.net < 0 ? "text-red-700" : ""}>{fcfa(x.result.net)}</strong>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <MissionOperations missionId={m.id} ops={ops} open={open} defaultRevenueKind={m.kind === "voyage_commercial" ? "places" : "prestation"} />

      <Card title={`Colis de ce départ (${parcels.length})`} className="mt-6">
        <ParcelList parcels={parcels} />
        {open && (
          <details className="mt-4 rounded-xl border border-border p-4" open={parcels.length === 0}>
            <summary className="cursor-pointer text-sm font-semibold">Ajouter un colis</summary>
            <div className="mt-3">
              <ParcelForm missionId={m.id} pickup={m.pickup} destination={m.destination} />
            </div>
          </details>
        )}
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {open ? (
          <Card title="Clôturer la mission">
            <p className="mb-3 text-sm text-muted-foreground">La clôture fige les recettes et dépenses, met à jour le compteur du véhicule et signale les incidents à la flotte.</p>
            <CloseMissionForm missionId={m.id} mileageStart={m.mileageStart} mileageEnd={m.mileageEnd} needsMileage={!!m.vehicleId} />
          </Card>
        ) : (
          <Card title="Rapport de clôture">
            <KeyValues
              items={[
                ["Clôturée par", closer?.fullName ?? "—"],
                ["Date", m.closedAt ? fdatetime(m.closedAt) : "—"],
                ["Kilométrage", m.mileageStart !== null && m.mileageEnd !== null ? `${m.mileageStart} → ${m.mileageEnd} km` : "—"],
                ["Incidents", m.incidents ?? "Aucun"],
                ["Rapport", m.closingReport ?? "—"],
              ]}
            />
          </Card>
        )}
        <Card title="Fiche de mission">
          {open ? (
            <MissionForm mission={m} options={{ customers, vehicles, drivers, contracts }} />
          ) : (
            <p className="text-sm text-muted-foreground">Mission clôturée : la fiche n&apos;est plus modifiable.</p>
          )}
        </Card>
      </div>
    </>
  );
}
