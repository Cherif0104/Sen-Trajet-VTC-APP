"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, Loader2, MapPinned, Plus, Route, Trash2 } from "lucide-react";
import { ActionForm, FormField, SelectField, SubmitButton, TextField, useFormState } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { quoteFromCircuit, saveCircuitDefaults, type CircuitDraft } from "@/server/actions/circuit";
import { allInclusive, circuitCost, dryRental, matrix, perPerson, zoneOf, type Extra, type VehicleOption } from "@/lib/circuit";
import { ACCOUNT_TYPES } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PartnerClause } from "@/components/app/partner-clause";

type Profile = {
  vehicleCostPerDay: number;
  driverCostPerDay: number;
  fuelCostPerKm: number;
  maintenanceCostPerKm: number;
  targetMarginPct: number;
  minMarginPct: number;
  dayPriceDakar: number | null;
  dayPriceOutside: number | null;
};
type Vehicle = { id: string; label: string; seats: number | null; profile: Profile | null };
type Option = { key: string; source: "flotte" | "partenaire"; vehicleId: string; label: string; seats: string; costPerDay: string; driverIncluded: boolean; driverPerDay: string; consumptionL100: string; supplierId: string };
type RouteRow = { id: string; name: string; stops: string[]; legsKm: string[]; legsHours: (number | null)[]; unresolved: string[] };
type ExtraRow = { label: string; amount: string; perPerson: boolean };

const money = (s: string) => Number(s.replace(/\D/g, "")) || 0;
const decimal = (s: string) => {
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const daysBetween = (a: string, b: string) => (a && b && b >= a ? Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1 : a ? 1 : 0);
let seq = 0;
const newKey = () => `o${Date.now().toString(36)}${seq++}`;
const newRoute = (stops: string[]): RouteRow => ({ id: newKey(), name: "", stops, legsKm: stops.slice(1).map(() => ""), legsHours: stops.slice(1).map(() => null), unresolved: [] });

function toVehicleOption(o: Option, vehicles: Vehicle[]): VehicleOption | null {
  if (o.source === "flotte") {
    const v = vehicles.find((x) => x.id === o.vehicleId);
    if (!v?.profile || !v.seats) return null;
    return {
      key: o.key,
      label: v.label,
      seats: v.seats,
      source: "flotte",
      costPerDay: v.profile.vehicleCostPerDay,
      driverIncluded: false,
      driverPerDay: v.profile.driverCostPerDay,
      consumptionL100: null,
      fuelCostPerKm: v.profile.fuelCostPerKm,
      maintenancePerKm: v.profile.maintenanceCostPerKm,
      dayPriceDakar: v.profile.dayPriceDakar,
      dayPriceOutside: v.profile.dayPriceOutside,
    };
  }
  const seats = money(o.seats);
  const costPerDay = money(o.costPerDay);
  const consumption = decimal(o.consumptionL100);
  if (!seats || !costPerDay || !consumption) return null;
  return {
    key: o.key,
    label: o.label.trim() || `Véhicule ${seats} places`,
    seats,
    source: "partenaire",
    costPerDay,
    driverIncluded: o.driverIncluded,
    driverPerDay: money(o.driverPerDay),
    consumptionL100: consumption,
    fuelCostPerKm: null,
    maintenancePerKm: 0,
    dayPriceDakar: null,
    dayPriceOutside: null,
  };
}

export function CircuitCalculator(props: {
  vehicles: Vehicle[];
  suppliers: { value: string; label: string }[];
  customers: { value: string; label: string }[];
  defaults: { fuelPricePerLiter: number | null; driverNight: number | null; partnerClause: string };
  taxRate: number;
  canSaveDefaults: boolean;
}) {
  return (
    <ActionForm action={quoteFromCircuit} className="space-y-6">
      <CircuitBody {...props} />
    </ActionForm>
  );
}

function CircuitBody({ vehicles, suppliers, customers, defaults, taxRate, canSaveDefaults }: Parameters<typeof CircuitCalculator>[0]) {
  const state = useFormState();
  const priced = vehicles.filter((v) => v.profile && v.seats);
  const [routes, setRoutes] = useState<RouteRow[]>(() => [newRoute(["Dakar", "", "Dakar"])]);
  const [localKm, setLocalKm] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [daysOverride, setDaysOverride] = useState("");
  const [nightsOverride, setNightsOverride] = useState("");
  const [people, setPeople] = useState("");
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [fuelPrice, setFuelPrice] = useState(defaults.fuelPricePerLiter ? String(defaults.fuelPricePerLiter) : "");
  const [tolls, setTolls] = useState("");
  const [driverNight, setDriverNight] = useState(defaults.driverNight ? String(defaults.driverNight) : "");
  const [extras, setExtras] = useState<ExtraRow[]>([]);
  const [margin, setMargin] = useState(priced[0]?.profile ? String(priced[0].profile.targetMarginPct) : "");
  const [roundTo, setRoundTo] = useState("500");
  const [options, setOptions] = useState<Option[]>(() => [
    priced[0]
      ? { key: newKey(), source: "flotte", vehicleId: priced[0].id, label: "", seats: "", costPerDay: "", driverIncluded: false, driverPerDay: "", consumptionL100: "", supplierId: "" }
      : { key: newKey(), source: "partenaire", vehicleId: "", label: "", seats: "", costPerDay: "", driverIncluded: true, driverPerDay: "", consumptionL100: "", supplierId: "" },
  ]);
  const [chosen, setChosen] = useState("");
  const [formula, setFormula] = useState<"forfait" | "par_personne" | "seche">("par_personne");
  const [existing, setExisting] = useState(false);
  const [savingDefaults, startSaving] = useTransition();

  const routeKm = routes.reduce((t, r) => t + r.legsKm.reduce((s, x) => s + money(x), 0), 0);
  const stops = routes.flatMap((r) => r.stops);
  const km = routeKm + money(localKm);
  const days = money(daysOverride) || daysBetween(startDate, endDate);
  const nights = nightsOverride !== "" ? money(nightsOverride) : Math.max(0, days - 1);
  const n = money(people);
  const lo = range ? money(range.from) : Math.max(1, n ? n - 3 : 10);
  const hi = range ? money(range.to) : n ? n + 7 : 24;
  const marginPct = Math.min(89, decimal(margin));
  const input = {
    km,
    days: Math.max(1, days),
    nights,
    fuelPricePerLiter: decimal(fuelPrice),
    tolls: money(tolls),
    driverNight: money(driverNight),
    extras: extras.map((e) => ({ label: e.label.trim(), amount: money(e.amount), perPerson: e.perPerson })).filter((e) => e.label && e.amount) as Extra[],
    marginPct,
    roundTo: Number(roundTo),
  };
  const resolved = options.map((o) => ({ o, v: toVehicleOption(o, vehicles) }));
  const ready = resolved.filter((r): r is { o: Option; v: VehicleOption } => !!r.v);
  const zone = zoneOf(stops);
  const needsFuel = ready.some((r) => r.v.source === "partenaire") && !input.fuelPricePerLiter;
  const canPrice = km > 0 && days > 0 && margin !== "" && !needsFuel;
  const rows = canPrice && ready.length && lo && hi ? matrix(ready.map((r) => r.v), input, lo, hi) : [];
  const selected = ready.find((r) => r.o.key === chosen) ?? ready.find((r) => !n || n <= r.v.seats) ?? null;
  const dry = selected ? dryRental(selected.v, input.days, zone) : null;

  const setRoute = (id: string, next: RouteRow) => setRoutes((l) => l.map((r) => (r.id === id ? next : r)));
  const addRoute = () => setRoutes((l) => [...l, newRoute([l.at(-1)?.stops.filter(Boolean).at(-1) ?? "", ""])]);

  const setOption = (key: string, patch: Partial<Option>) => setOptions((l) => l.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const addOption = (source: Option["source"]) =>
    setOptions((l) => [...l, { key: newKey(), source, vehicleId: source === "flotte" ? (priced.find((v) => !l.some((o) => o.vehicleId === v.id))?.id ?? priced[0]?.id ?? "") : "", label: "", seats: "", costPerDay: "", driverIncluded: true, driverPerDay: "", consumptionL100: "", supplierId: "" }]);

  const draft: CircuitDraft = {
    routes: routes.map((r) => ({ name: r.name.trim(), stops: r.stops.map((x) => x.trim()), legsKm: r.legsKm.map((x) => money(x) || null) })),
    localKm: money(localKm),
    startDate,
    endDate,
    days: input.days,
    nights,
    people: n,
    fuelPricePerLiter: input.fuelPricePerLiter,
    tolls: input.tolls,
    driverNight: input.driverNight,
    extras: input.extras,
    marginPct,
    roundTo: input.roundTo,
    options: ready.map(({ o }) => ({ key: o.key, source: o.source, vehicleId: o.vehicleId || null, supplierId: o.supplierId || null, label: o.label, seats: money(o.seats), costPerDay: money(o.costPerDay), driverIncluded: o.driverIncluded, driverPerDay: money(o.driverPerDay), consumptionL100: decimal(o.consumptionL100) })),
  };

  const quotePrice = !selected || !canPrice ? null : formula === "seche" ? (dry?.total ?? null) : formula === "par_personne" ? (n ? perPerson(selected.v, input, n).total : null) : allInclusive(selected.v, input, n).price;

  return (
    <>
      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="font-semibold">1. Itinéraires et dates</h2>
        <p className="mt-1 text-sm text-muted-foreground">Un itinéraire par trajet (aller, excursions, retour…). Les km se calculent d&apos;après la carte ou se saisissent à la main.</p>
        <div className="mt-4 space-y-4">
          {routes.map((r, i) => (
            <RouteEditor key={r.id} route={r} index={i} onChange={(next) => setRoute(r.id, next)} onRemove={routes.length > 1 ? () => setRoutes((l) => l.filter((x) => x.id !== r.id)) : undefined} />
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={addRoute}>
          <Plus className="size-4" /> Ajouter un itinéraire
        </Button>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Km de déplacements sur place" value={localKm} onChange={setLocalKm} inputMode="numeric" hint="Navettes, visites, marge de sécurité." />
          <Field label="Date de départ" type="date" value={startDate} onChange={setStartDate} />
          <Field label="Date de retour" type="date" value={endDate} onChange={setEndDate} min={startDate || undefined} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Jours" value={daysOverride || (days ? String(days) : "")} onChange={setDaysOverride} inputMode="numeric" />
            <Field label="Nuits" value={nightsOverride !== "" ? nightsOverride : String(nights)} onChange={setNightsOverride} inputMode="numeric" />
          </div>
        </div>
        <p className="mt-3 text-sm">
          Total : <strong>{km.toLocaleString("fr-FR")} km</strong>
          {routeKm > 0 && money(localKm) > 0 && <span className="text-muted-foreground"> ({routes.length > 1 ? `${routes.length} itinéraires` : "itinéraire"} {routeKm.toLocaleString("fr-FR")} km + sur place {money(localKm).toLocaleString("fr-FR")} km)</span>}
          {" · "}
          {days ? `${days} jour${days > 1 ? "s" : ""}, ${nights} nuit${nights > 1 ? "s" : ""}` : "dates à préciser"} · zone {zone === "dakar" ? "Dakar" : "hors Dakar"}
        </p>
      </section>

      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="font-semibold">2. Véhicules à comparer</h2>
        <p className="mt-1 text-sm text-muted-foreground">Un véhicule de la flotte reprend ses coûts réels. Pour un véhicule loué chez un partenaire, saisissez son loyer et sa consommation.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {options.map((o, idx) => {
            const v = resolved[idx].v;
            const fleet = vehicles.find((x) => x.id === o.vehicleId);
            return (
              <div key={o.key} className="space-y-3 rounded-xl border border-border p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1 rounded-lg bg-mist p-1 text-sm">
                    {(["flotte", "partenaire"] as const).map((src) => (
                      <button key={src} type="button" onClick={() => setOption(o.key, { source: src, vehicleId: src === "flotte" ? (o.vehicleId || priced[0]?.id || "") : o.vehicleId })} className={cn("rounded-md px-3 py-1", o.source === src && "bg-white font-medium shadow-sm")}>
                        {src === "flotte" ? "Notre flotte" : "Location partenaire"}
                      </button>
                    ))}
                  </div>
                  {options.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => setOptions((l) => l.filter((x) => x.key !== o.key))} aria-label="Retirer ce véhicule">
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
                {o.source === "flotte" ? (
                  <>
                    <Select label="Véhicule" value={o.vehicleId} onChange={(id) => setOption(o.key, { vehicleId: id })} options={[{ value: "", label: "Choisir" }, ...vehicles.map((x) => ({ value: x.id, label: `${x.label}${x.seats ? ` · ${x.seats} places` : ""}${x.profile ? "" : " (non paramétré)"}` }))]} />
                    {fleet && !fleet.profile && (
                      <p className="text-sm text-amber-800">
                        Coûts non renseignés.{" "}
                        <Link href="/admin/devis/tarifs" className="underline">
                          Paramétrer ce véhicule
                        </Link>
                      </p>
                    )}
                    {fleet && !fleet.seats && (
                      <p className="text-sm text-amber-800">
                        Nombre de places manquant.{" "}
                        <Link href={`/admin/vehicules/${fleet.id}`} className="underline">
                          Compléter la fiche
                        </Link>
                      </p>
                    )}
                    {fleet?.profile && (
                      <p className="text-xs text-muted-foreground">
                        Coût véhicule {fcfa(fleet.profile.vehicleCostPerDay)}/jour · chauffeur {fcfa(fleet.profile.driverCostPerDay)}/jour · carburant {String(fleet.profile.fuelCostPerKm).replace(".", ",")} FCFA/km
                        {fleet.profile.dayPriceOutside || fleet.profile.dayPriceDakar ? ` · location sèche ${fleet.profile.dayPriceDakar ? `Dakar ${fcfa(fleet.profile.dayPriceDakar)}` : ""}${fleet.profile.dayPriceDakar && fleet.profile.dayPriceOutside ? ", " : ""}${fleet.profile.dayPriceOutside ? `hors Dakar ${fcfa(fleet.profile.dayPriceOutside)}` : ""}` : ""}
                      </p>
                    )}
                  </>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Désignation" value={o.label} onChange={(x) => setOption(o.key, { label: x })} placeholder="Ex. Toyota Coaster 28 places" list="partner-vehicles" />
                    <Field label="Places passagers" value={o.seats} onChange={(x) => setOption(o.key, { seats: x })} inputMode="numeric" />
                    <Field label="Loyer par jour (FCFA)" value={o.costPerDay} onChange={(x) => setOption(o.key, { costPerDay: x })} inputMode="numeric" />
                    <Field label="Consommation (L/100 km)" value={o.consumptionL100} onChange={(x) => setOption(o.key, { consumptionL100: x })} inputMode="decimal" hint="Donnée par le partenaire ou relevée." />
                    <label className="flex items-center gap-2 text-sm sm:col-span-2">
                      <input type="checkbox" checked={o.driverIncluded} onChange={(e) => setOption(o.key, { driverIncluded: e.target.checked })} className="size-4" /> Chauffeur fourni dans le loyer
                    </label>
                    {!o.driverIncluded && <Field label="Chauffeur par jour (FCFA)" value={o.driverPerDay} onChange={(x) => setOption(o.key, { driverPerDay: x })} inputMode="numeric" />}
                    {suppliers.length > 0 && <Select label="Partenaire (facultatif)" value={o.supplierId} onChange={(x) => setOption(o.key, { supplierId: x })} options={[{ value: "", label: "Non précisé" }, ...suppliers]} />}
                  </div>
                )}
                {!v && <p className="text-xs text-muted-foreground">Complétez ce véhicule pour l&apos;inclure dans le calcul.</p>}
              </div>
            );
          })}
        </div>
        <datalist id="partner-vehicles">
          <option value="Toyota Coaster" />
          <option value="Minibus 18 places" />
          <option value="Minibus 20 places" />
          <option value="Bus 28 places" />
        </datalist>
        {options.length < 4 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {priced.length > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={() => addOption("flotte")}>
                <Plus className="size-4" /> Véhicule de la flotte
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => addOption("partenaire")}>
              <Plus className="size-4" /> Véhicule loué chez un partenaire
            </Button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="font-semibold">3. Frais de route et marge</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Prix du litre de carburant (FCFA)" value={fuelPrice} onChange={setFuelPrice} inputMode="numeric" hint="Prix à la pompe du jour." error={needsFuel ? "Nécessaire pour les véhicules loués." : undefined} />
          <Field label="Péages et stationnement (total)" value={tolls} onChange={setTolls} inputMode="numeric" />
          <Field label="Nuit du chauffeur (hébergement + repas)" value={driverNight} onChange={setDriverNight} inputMode="numeric" hint="Par nuit et par véhicule." />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Marge (%)" value={margin} onChange={setMargin} inputMode="numeric" hint="Sur le prix de vente." />
            <Select label="Arrondi" value={roundTo} onChange={setRoundTo} options={[{ value: "100", label: "100" }, { value: "500", label: "500" }, { value: "1000", label: "1 000" }, { value: "5000", label: "5 000" }]} />
          </div>
        </div>
        {canSaveDefaults && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2 h-8 text-xs"
            disabled={savingDefaults || (!fuelPrice && !driverNight)}
            onClick={() =>
              startSaving(async () => {
                const fd = new FormData();
                fd.set("fuelPricePerLiter", String(money(fuelPrice) || ""));
                fd.set("driverNight", String(money(driverNight) || ""));
                const r = await saveCircuitDefaults(fd);
                if (r.ok) toast.success(r.message ?? "Enregistré.");
                else toast.error(r.message ?? "Erreur.");
              })
            }
          >
            Garder ce prix du litre et cette nuit chauffeur par défaut
          </Button>
        )}
        <div className="mt-4 space-y-2">
          <p className="text-sm font-medium">Autres frais du séjour</p>
          {extras.map((e, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Input value={e.label} onChange={(ev) => setExtras((l) => l.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)))} placeholder="Ex. Guide, entrée des cascades" aria-label="Libellé du frais" className="h-9 min-w-40 flex-1 bg-white text-sm" />
              <Input value={e.amount} onChange={(ev) => setExtras((l) => l.map((x, j) => (j === i ? { ...x, amount: ev.target.value } : x)))} inputMode="numeric" placeholder="Montant" aria-label="Montant" className="h-9 w-28 bg-white text-sm" />
              <select value={e.perPerson ? "p" : "g"} onChange={(ev) => setExtras((l) => l.map((x, j) => (j === i ? { ...x, perPerson: ev.target.value === "p" } : x)))} aria-label="Base du frais" className="h-9 rounded-md border border-input bg-white px-2 text-sm">
                <option value="g">pour le groupe</option>
                <option value="p">par personne</option>
              </select>
              <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => setExtras((l) => l.filter((_, j) => j !== i))} aria-label="Retirer le frais">
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setExtras((l) => [...l, { label: "", amount: "", perPerson: false }])}>
            <Plus className="size-4" /> Ajouter un frais
          </Button>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-semibold">4. Comparaison et matrice des prix</h2>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Personnes" value={people} onChange={setPeople} inputMode="numeric" className="w-28" />
            <Field label="Matrice de" value={range ? range.from : String(lo)} onChange={(x) => setRange({ from: x, to: range ? range.to : String(hi) })} inputMode="numeric" className="w-24" />
            <Field label="à" value={range ? range.to : String(hi)} onChange={(x) => setRange({ from: range ? range.from : String(lo), to: x })} inputMode="numeric" className="w-24" />
          </div>
        </div>
        {!canPrice || ready.length === 0 ? (
          <p className="mt-4 rounded-lg bg-mist p-4 text-sm text-muted-foreground">
            {[!km && "les kilomètres", !days && "les dates ou le nombre de jours", margin === "" && "la marge", needsFuel && "le prix du litre", !ready.length && "au moins un véhicule complet"].filter(Boolean).join(", ").replace(/^./, (c) => `Indiquez ${c}`)} pour afficher le chiffrage.
          </p>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[30rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="sticky left-0 bg-white py-2 pr-3 font-medium">Coût du circuit{n ? ` (${n} pers.)` : ""}</th>
                    {ready.map((r) => (
                      <th key={r.o.key} className="px-2 py-2 text-right font-medium">
                        {r.v.label}
                        <span className="block font-normal">{r.v.seats} places</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["vehicle", "Véhicule (loyer ou coût)"],
                      ["driver", "Chauffeur"],
                      ["fuel", "Carburant"],
                      ["maintenance", "Entretien"],
                      ["lodging", "Nuits du chauffeur"],
                      ["tolls", "Péages"],
                      ["extras", "Autres frais"],
                    ] as const
                  ).map(([k, label]) => (
                    <tr key={k} className="border-b border-border/60">
                      <td className="sticky left-0 bg-white py-1.5 pr-3">{label}</td>
                      {ready.map((r) => {
                        const c = circuitCost(r.v, input, n);
                        return (
                          <td key={r.o.key} className="px-2 py-1.5 text-right tabular-nums">
                            {fcfa(c[k])}
                            {k === "fuel" && (
                              <span className="block text-xs text-muted-foreground">
                                {input.fuelPricePerLiter ? `${Math.round(c.fuel / input.fuelPricePerLiter).toLocaleString("fr-FR")} L · ` : ""}
                                {String(Math.round(c.perKm * 10) / 10).replace(".", ",")} F/km
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr className="border-b border-border font-semibold">
                    <td className="sticky left-0 bg-white py-2 pr-3">Coût total</td>
                    {ready.map((r) => (
                      <td key={r.o.key} className="px-2 py-2 text-right tabular-nums">
                        {fcfa(circuitCost(r.v, input, n).total)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="sticky left-0 bg-white py-2 pr-3">Forfait tout compris HT (marge {marginPct} %)</td>
                    {ready.map((r) => {
                      const a = allInclusive(r.v, input, n);
                      return (
                        <td key={r.o.key} className="px-2 py-2 text-right font-semibold tabular-nums text-primary">
                          {fcfa(a.price)}
                          <span className="block text-xs font-normal text-muted-foreground">marge {fcfa(a.margin)}</span>
                        </td>
                      );
                    })}
                  </tr>
                  {n > 0 && (
                    <tr className="border-b border-border/60">
                      <td className="sticky left-0 bg-white py-2 pr-3">Prix par personne ({n} pers.)</td>
                      {ready.map((r) => {
                        if (n > r.v.seats)
                          return (
                            <td key={r.o.key} className="px-2 py-2 text-right text-xs text-red-700">
                              Trop petit
                            </td>
                          );
                        const p = perPerson(r.v, input, n);
                        return (
                          <td key={r.o.key} className="px-2 py-2 text-right font-semibold tabular-nums">
                            {fcfa(p.unit)}
                            <span className="block text-xs font-normal text-muted-foreground">total {fcfa(p.total)}</span>
                          </td>
                        );
                      })}
                    </tr>
                  )}
                  <tr>
                    <td className="sticky left-0 bg-white py-2 pr-3">
                      Location sèche {zone === "dakar" ? "Dakar" : "hors Dakar"}
                      <span className="block text-xs text-muted-foreground">sans carburant ni frais de route</span>
                    </td>
                    {ready.map((r) => {
                      const d = dryRental(r.v, input.days, zone);
                      return (
                        <td key={r.o.key} className="px-2 py-2 text-right tabular-nums">
                          {d ? (
                            <>
                              {fcfa(d.total)}
                              <span className="block text-xs text-muted-foreground">
                                {d.days} × {fcfa(d.unit)}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-muted-foreground">non fixé</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>

            <h3 className="mt-6 text-sm font-semibold">Prix par personne selon l&apos;effectif</h3>
            <p className="text-xs text-muted-foreground">Forfait tout compris partagé entre les voyageurs, arrondi au palier supérieur. « — » : le véhicule n&apos;a pas assez de places.</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[22rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="sticky left-0 bg-white py-2 pr-3 font-medium">Personnes</th>
                    {ready.map((r) => (
                      <th key={r.o.key} className="px-2 py-2 text-right font-medium">
                        {r.v.label} ({r.v.seats})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.people} className={cn("border-b border-border/60", row.people === n && "bg-primary/5 font-semibold")}>
                      <td className="sticky left-0 bg-white py-1.5 pr-3">{row.people === n ? `${row.people} ◂` : row.people}</td>
                      {row.cells.map((c, i) => (
                        <td key={ready[i].o.key} className="px-2 py-1.5 text-right tabular-nums">
                          {c ? (
                            <>
                              {fcfa(c.unit)}
                              <span className="block text-xs font-normal text-muted-foreground">{fcfa(c.total)}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="font-semibold">5. Créer le devis</h2>
        <input type="hidden" name="circuit" value={JSON.stringify(draft)} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Select
            label="Véhicule proposé"
            name="option"
            value={selected?.o.key ?? ""}
            onChange={setChosen}
            options={ready.length ? ready.map((r) => ({ value: r.o.key, label: `${r.v.label} · ${r.v.seats} places${n > r.v.seats ? " (trop petit)" : ""}` })) : [{ value: "", label: "Aucun véhicule complet" }]}
            error={state?.errors?.option}
          />
          <Select
            label="Formule"
            name="formula"
            value={formula}
            onChange={(x) => setFormula(x as typeof formula)}
            options={[
              { value: "par_personne", label: "Prix par personne (tout compris)" },
              { value: "forfait", label: "Forfait tout compris pour le groupe" },
              { value: "seche", label: `Location sèche ${zone === "dakar" ? "Dakar" : "hors Dakar"} (carburant client)${dry ? "" : " — tarif non fixé"}` },
            ]}
          />
        </div>
        {selected?.v.source === "partenaire" && <PartnerClause key={selected.o.key} defaultText={defaults.partnerClause} defaultChecked canSave={canSaveDefaults} className="mt-4 rounded-lg bg-mist p-3" />}
        <div className="mt-4 space-y-3">
          <div className="flex gap-2 text-sm">
            <Button type="button" size="sm" variant={existing ? "default" : "outline"} onClick={() => setExisting(true)}>
              Client existant
            </Button>
            <Button type="button" size="sm" variant={existing ? "outline" : "default"} onClick={() => setExisting(false)}>
              Nouveau prospect
            </Button>
          </div>
          {existing ? (
            <SelectField name="customerId" create="client" label="Client ou prospect" options={customers} placeholder="Choisir" />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField name="fullName" label="Nom et prénom" required />
              <SelectField name="type" label="Type" options={ACCOUNT_TYPES} defaultValue="particulier" />
              <TextField name="phone" type="tel" label="Téléphone" placeholder="77 000 00 00" />
              <TextField name="email" type="email" label="E-mail" />
              <TextField name="companyName" label="Structure (facultatif)" />
              <TextField name="city" label="Ville" />
            </div>
          )}
        </div>
        <div className="mt-5 flex flex-col gap-3 rounded-xl bg-mist p-4 sm:flex-row sm:items-center sm:justify-between">
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Total HT</dt>
              <dd className="font-semibold">{quotePrice !== null ? fcfa(quotePrice) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">TVA {taxRate} %</dt>
              <dd className="font-semibold">{quotePrice !== null ? fcfa(Math.round((quotePrice * taxRate) / 100)) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Total TTC</dt>
              <dd className="font-semibold">{quotePrice !== null ? fcfa(quotePrice + Math.round((quotePrice * taxRate) / 100)) : "—"}</dd>
            </div>
          </dl>
          <SubmitButton pendingLabel="Création du devis…">
            <MapPinned className="size-4" /> Créer le devis brouillon
          </SubmitButton>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Le détail des coûts reste interne : le client voit le prix, l&apos;itinéraire et ce qui est inclus.</p>
      </section>
    </>
  );
}

function RouteEditor({ route, index, onChange, onRemove }: { route: RouteRow; index: number; onChange: (r: RouteRow) => void; onRemove?: () => void }) {
  const [routing, startRouting] = useTransition();
  const { stops, legsKm, legsHours } = route;
  const km = legsKm.reduce((s, x) => s + money(x), 0);
  const patch = (p: Partial<RouteRow>) => onChange({ ...route, ...p });
  const insertStop = (i: number) =>
    patch({ stops: [...stops.slice(0, i + 1), "", ...stops.slice(i + 1)], legsKm: [...legsKm.slice(0, i), "", "", ...legsKm.slice(i + 1)], legsHours: [...legsHours.slice(0, i), null, null, ...legsHours.slice(i + 1)] });
  const removeStop = (i: number) => {
    if (stops.length <= 2) return;
    const merge = <T,>(l: T[], empty: T) => (i === 0 ? l.slice(1) : i === stops.length - 1 ? l.slice(0, -1) : [...l.slice(0, i - 1), empty, ...l.slice(i + 1)]);
    patch({ stops: stops.filter((_, j) => j !== i), legsKm: merge(legsKm, ""), legsHours: merge(legsHours, null) });
  };
  const moveStop = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= stops.length) return;
    patch({ stops: stops.map((x, k) => (k === i ? stops[j] : k === j ? stops[i] : x)), legsKm: legsKm.map(() => ""), legsHours: legsHours.map(() => null) });
  };
  const computeDistances = () =>
    startRouting(async () => {
      const list = stops.map((x) => x.trim());
      if (list.some((x) => !x)) {
        toast.error("Renseignez toutes les étapes avant de calculer.");
        return;
      }
      const res = await fetch("/api/distance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stops: list }) }).catch(() => null);
      const data = res?.ok ? ((await res.json()) as { legs: ({ km: number; hours: number } | null)[]; unresolved: string[] }) : null;
      if (!data) {
        toast.error("Service de distances indisponible : saisissez les km à la main.");
        return;
      }
      patch({ legsKm: legsKm.map((x, i) => (data.legs[i] ? String(data.legs[i]!.km) : x)), legsHours: data.legs.map((x) => x?.hours ?? null), unresolved: data.unresolved });
      const missing = data.legs.filter((x) => !x).length;
      if (missing) toast.warning(`${missing} tronçon${missing > 1 ? "s" : ""} sans distance : saisissez les km.`);
      else toast.success("Distances calculées. Vérifiez-les avant de chiffrer.");
    });
  const n = index + 1;
  return (
    <div className="rounded-xl border border-border p-3 md:p-4" data-route={n}>
      <div className="flex flex-wrap items-center gap-2">
        <Input value={route.name} onChange={(e) => patch({ name: e.target.value })} placeholder={`Itinéraire ${n} (ex. Aller, Excursion, Retour)`} aria-label={`Nom de l'itinéraire ${n}`} className="h-9 min-w-40 flex-1 bg-white text-sm font-medium" />
        <span className="text-sm text-muted-foreground">{km.toLocaleString("fr-FR")} km</span>
        <Button type="button" variant="outline" size="sm" onClick={computeDistances} disabled={routing}>
          {routing ? <Loader2 className="size-4 animate-spin" /> : <Route className="size-4" />} Calculer les distances
        </Button>
        {onRemove && (
          <Button type="button" variant="ghost" size="icon" className="size-8" onClick={onRemove} aria-label={`Retirer l'itinéraire ${n}`}>
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
      <ol className="mt-3 space-y-1">
        {stops.map((s, i) => (
          <li key={i}>
            <div className="flex items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-mist text-xs font-semibold">{i + 1}</span>
              <Input value={s} onChange={(e) => patch({ stops: stops.map((x, j) => (j === i ? e.target.value : x)) })} placeholder={i === 0 ? "Départ" : i === stops.length - 1 ? "Arrivée" : "Étape"} aria-label={`Itinéraire ${n}, étape ${i + 1}`} className={cn("h-10 bg-white text-base md:text-sm", route.unresolved.includes(s.trim()) && "border-amber-500")} />
              <div className="flex shrink-0">
                <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => moveStop(i, -1)} disabled={i === 0} aria-label="Monter">
                  <ArrowUp className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => moveStop(i, 1)} disabled={i === stops.length - 1} aria-label="Descendre">
                  <ArrowDown className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => removeStop(i)} disabled={stops.length <= 2} aria-label="Retirer l'étape">
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
            {i < stops.length - 1 && (
              <div className="ml-3.5 flex items-center gap-2 border-l-2 border-dashed border-border py-1.5 pl-5">
                <Input value={legsKm[i] ?? ""} onChange={(e) => patch({ legsKm: legsKm.map((x, j) => (j === i ? e.target.value : x)) })} inputMode="numeric" placeholder="km" aria-label={`Itinéraire ${n}, km de l'étape ${i + 1} à ${i + 2}`} className="h-8 w-24 bg-white text-sm" />
                <span className="text-xs text-muted-foreground">km{legsHours[i] ? ` · environ ${String(legsHours[i]).replace(".", ",")} h de route` : ""}</span>
                <Button type="button" variant="ghost" size="sm" className="ml-auto h-7 text-xs" onClick={() => insertStop(i)}>
                  <Plus className="size-3.5" /> Étape
                </Button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {route.unresolved.length > 0 && (
        <p className="mt-3 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="size-4 shrink-0" /> Introuvable sur la carte : {route.unresolved.join(", ")}. Précisez le nom (ex. « Iwol, Kédougou ») ou saisissez les km.
        </p>
      )}
    </div>
  );
}

function Field({ label, value, onChange, error, hint, className, ...props }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; className?: string } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const id = useId();
  return (
    <FormField label={label} name={id} htmlFor={id} error={error} hint={hint} className={className}>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined} className="h-10 rounded-lg bg-white text-base md:text-sm" {...props} />
    </FormField>
  );
}

function Select({ label, name, value, onChange, options, error }: { label: string; name?: string; value: string; onChange: (v: string) => void; options: readonly { value: string; label: string }[]; error?: string }) {
  const id = useId();
  return (
    <FormField label={label} name={name ?? id} htmlFor={id} error={error}>
      <select id={id} name={name} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded-lg border border-input bg-white px-3 text-base md:text-sm">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}
