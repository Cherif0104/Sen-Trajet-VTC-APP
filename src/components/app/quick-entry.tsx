import Link from "next/link";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { ArrowLeft, CalendarDays, Fuel, HandCoins, Package, Receipt, Route, Wallet } from "lucide-react";
import { ExpenseForm } from "@/components/app/expense-form";
import { MissionExpenseForm, RevenueForm } from "@/components/app/mission-ops-forms";
import { MissionBalance } from "@/components/app/mission-operations";
import { ParcelForm } from "@/components/app/parcel-forms";
import { getDb, schema } from "@/server/db";
import { kmOf, missionOperations } from "@/server/missions";
import { supplierOptions, vehicleOptions } from "@/server/queries/admin";
import { employeeOptions } from "@/server/queries/hr";
import { fdate } from "@/lib/format";

const KINDS = {
  recette: { label: "Recette de trajet", hint: "Places, bagages, prestation", icon: Wallet, mission: true },
  "depense-trajet": { label: "Dépense de trajet", hint: "Carburant, péage, coxeur…", icon: Fuel, mission: true },
  colis: { label: "Colis", hint: "Photo et téléphones", icon: Package, mission: true },
  depense: { label: "Dépense", hint: "Hors trajet, avec preuve", icon: Receipt, mission: false },
} as const;
type Kind = keyof typeof KINDS;

type Props = {
  base: string;
  sp: Record<string, string | string[] | undefined>;
  /** Restreint aux missions de ce chauffeur. */
  driverUserId?: string;
  finance?: boolean;
  links?: { href: string; label: string; hint: string; icon: "route" | "leave" | "advance" }[];
};

const LINK_ICONS = { route: Route, leave: CalendarDays, advance: HandCoins };

/** Saisie rapide pensée pour le téléphone : une tuile, une mission, un formulaire court. */
export async function QuickEntry({ base, sp, driverUserId, finance = false, links = [] }: Props) {
  const kind = (typeof sp.t === "string" && sp.t in KINDS ? sp.t : null) as Kind | null;
  const missionParam = typeof sp.m === "string" ? sp.m : null;

  if (!kind)
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {(Object.entries(KINDS) as [Kind, (typeof KINDS)[Kind]][]).map(([k, v]) => (
          <Link key={k} href={`${base}?t=${k}`} className="flex min-h-28 flex-col justify-between rounded-2xl border border-border bg-white p-4 active:scale-[0.98] hover:border-gold">
            <v.icon className="size-7 text-gold" />
            <span>
              <span className="block font-semibold">{v.label}</span>
              <span className="block text-xs text-muted-foreground">{v.hint}</span>
            </span>
          </Link>
        ))}
        {links.map((l) => {
          const Icon = LINK_ICONS[l.icon];
          return (
            <Link key={l.href} href={l.href} className="flex min-h-28 flex-col justify-between rounded-2xl border border-dashed border-border bg-white/60 p-4 hover:border-gold">
              <Icon className="size-7 text-muted-foreground" />
              <span>
                <span className="block font-semibold">{l.label}</span>
                <span className="block text-xs text-muted-foreground">{l.hint}</span>
              </span>
            </Link>
          );
        })}
      </div>
    );

  const meta = KINDS[kind];
  const back = (
    <Link href={missionParam && meta.mission ? `${base}?t=${kind}` : base} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
      <ArrowLeft className="size-4" /> {missionParam && meta.mission ? "Changer de départ" : "Autre saisie"}
    </Link>
  );

  if (kind === "depense") {
    const [vehicles, suppliers, employees] = finance ? await Promise.all([vehicleOptions(), supplierOptions(), employeeOptions()]) : [[], [], []];
    return (
      <>
        {back}
        <div className="rounded-2xl border border-border bg-white p-4">
          <h2 className="mb-3 font-semibold">{finance ? "Dépense de l'entreprise" : "Note de frais"}</h2>
          <ExpenseForm finance={finance} vehicles={vehicles} suppliers={suppliers} employees={employees} />
        </div>
      </>
    );
  }

  const db = await getDb();
  const openCond = or(inArray(schema.missions.status, ["planifiee", "en_cours"]), and(eq(schema.missions.status, "terminee"), isNull(schema.missions.closedAt)));
  const missions = await db
    .select({ id: schema.missions.id, reference: schema.missions.reference, pickup: schema.missions.pickup, destination: schema.missions.destination, status: schema.missions.status, startAt: schema.missions.startAt, mileageStart: schema.missions.mileageStart, mileageEnd: schema.missions.mileageEnd, expectedRevenue: schema.missions.expectedRevenue })
    .from(schema.missions)
    .leftJoin(schema.drivers, eq(schema.drivers.id, schema.missions.driverId))
    .where(driverUserId ? and(openCond, eq(schema.drivers.userId, driverUserId)) : openCond)
    .orderBy(desc(schema.missions.startAt))
    .limit(20);
  const inProgress = missions.filter((m) => m.status === "en_cours");
  const chosen = missions.find((m) => m.id === missionParam) ?? (missions.length === 1 ? missions[0] : inProgress.length === 1 && !missionParam ? inProgress[0] : null);

  if (!chosen)
    return (
      <>
        {back}
        <h2 className="mb-3 font-semibold">{meta.label} : sur quel départ ?</h2>
        {missions.length === 0 ? (
          <p className="rounded-2xl border border-border bg-white p-4 text-sm text-muted-foreground">
            Aucun départ ouvert. {driverUserId ? "Le bureau doit vous affecter une mission." : <Link href="/admin/missions/nouvelle?type=voyage_commercial" className="underline">Ouvrir un départ</Link>}
          </p>
        ) : (
          <ul className="space-y-2">
            {missions.map((m) => (
              <li key={m.id}>
                <Link href={`${base}?t=${kind}&m=${m.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-white p-4 hover:border-gold">
                  <span>
                    <span className="block font-medium">{[m.pickup, m.destination].filter(Boolean).join(" → ") || m.reference}</span>
                    <span className="text-xs text-muted-foreground">
                      {m.reference}
                      {m.startAt ? ` · ${fdate(m.startAt)}` : ""}
                    </span>
                  </span>
                  {m.status === "en_cours" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">En cours</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </>
    );

  const ops = await missionOperations(chosen.id);
  return (
    <>
      {back}
      <div className="mb-3 rounded-2xl bg-ink p-4 text-white">
        <p className="text-xs text-gold-light">{chosen.reference}</p>
        <p className="font-semibold">{[chosen.pickup, chosen.destination].filter(Boolean).join(" → ")}</p>
      </div>
      <div className="rounded-2xl border border-border bg-white p-4">
        <h2 className="mb-3 font-semibold">{meta.label}</h2>
        {kind === "recette" && <RevenueForm missionId={chosen.id} />}
        {kind === "depense-trajet" && <MissionExpenseForm missionId={chosen.id} />}
        {kind === "colis" && <ParcelForm missionId={chosen.id} pickup={chosen.pickup} destination={chosen.destination} />}
      </div>
      <div className="mt-4">
        <MissionBalance ops={ops} km={kmOf(chosen)} expected={chosen.expectedRevenue} compact />
      </div>
    </>
  );
}
