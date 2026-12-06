"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ClipboardPaste, History, Sparkles, Store } from "lucide-react";
import { ActionForm, FormField, SelectField, SubmitButton, TextAreaField, TextField, useFormState } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { quoteFromExpress, saveMarketRate } from "@/server/actions/market";
import { ACCOUNT_TYPES } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { MARKET_UNITS, marketUnitLabel, matchRates, quantityFor, suggestPrice, type MarketRate } from "@/lib/market";
import { parseRequest, type ParsedRequest, type ServiceKind } from "@/lib/request-parser";
import { simulate, type PricingProfile } from "@/lib/pricing";
import { routeKey } from "@/lib/mission-result";
import { cn } from "@/lib/utils";
import { PartnerClause } from "@/components/app/partner-clause";
import type { PriceHistory } from "@/server/queries/market";
import { CustomerField } from "@/components/app/customer-field";
import { matchCustomer, type CustomerOption } from "@/server/actions/customer-picker";

export function MarketRateForm({ rate, onDone }: { rate?: MarketRate & { notes?: string | null }; onDone?: () => void }) {
  return (
    <ActionForm action={saveMarketRate} resetOnSuccess={!rate} className="space-y-3">
      {rate && <input type="hidden" name="id" value={rate.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="label" label="Libellé" placeholder="ex. Place Dakar → Saint-Louis" defaultValue={rate?.label} required className="sm:col-span-2" />
        <SelectField name="unit" label="Prix exprimé" options={MARKET_UNITS} defaultValue={rate?.unit ?? "place"} required />
        <TextField name="vehicleType" label="Type de véhicule (facultatif)" placeholder="ex. Minibus 14 places" defaultValue={rate?.vehicleType} />
        <TextField name="origin" label="Départ" placeholder="ex. Dakar" defaultValue={rate?.origin} />
        <TextField name="destination" label="Arrivée ou zone" placeholder="ex. Saint-Louis" defaultValue={rate?.destination} />
        <TextField name="minPrice" label="Prix bas observé (FCFA HT)" inputMode="numeric" defaultValue={rate?.minPrice} required />
        <TextField name="maxPrice" label="Prix haut observé (FCFA HT)" inputMode="numeric" defaultValue={rate?.maxPrice} required />
        <TextField name="proDiscountPct" label="Remise client professionnel (%)" inputMode="numeric" defaultValue={rate?.proDiscountPct ?? 10} hint="Appliquée au prix haut, sans descendre sous le prix bas." />
        <TextField name="observedAt" label="Date du relevé" type="date" defaultValue={rate?.observedAt} />
        <TextField name="source" label="Source" placeholder="ex. Relevé gare routière, appel concurrent, direction" defaultValue={rate?.source} className="sm:col-span-2" />
        <TextAreaField name="notes" label="Remarques internes" defaultValue={rate?.notes} className="sm:col-span-2" />
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Enregistrement…">{rate ? "Mettre à jour" : "Ajouter à la grille"}</SubmitButton>
        {onDone && (
          <Button type="button" variant="ghost" className="h-11" onClick={onDone}>
            Fermer
          </Button>
        )}
      </div>
    </ActionForm>
  );
}

type Vehicle = { id: string; label: string; profile: (PricingProfile & { dayPriceDakar?: number | null; dayPriceOutside?: number | null }) | null };

type Fields = {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  companyName: string;
  type: string;
  service: ServiceKind;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  seats: string;
  passengers: string;
  vehicleId: string;
  vehicleHint: string;
  withDriver: boolean;
  conditions: string;
  relayedBy: string;
};

const EMPTY: Fields = {
  fullName: "",
  phone: "",
  email: "",
  address: "",
  companyName: "",
  type: "particulier",
  service: "location",
  origin: "",
  destination: "",
  startDate: "",
  endDate: "",
  seats: "",
  passengers: "",
  vehicleId: "",
  vehicleHint: "",
  withDriver: true,
  conditions: "",
  relayedBy: "",
};

const SERVICE_OPTIONS = [
  { value: "location", label: "Location ou mise à disposition (par jour)" },
  { value: "places", label: "Vente de places (par place)" },
  { value: "transfert", label: "Transfert ou trajet (par trajet)" },
];
const UNIT_OF: Record<ServiceKind, string> = { location: "jour", places: "place", transfert: "trajet" };
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").replace(/^221(?=\d{9}$)/, "");
const days = (a: string, b: string) => (a && b && b >= a ? Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1 : a ? 1 : null);

function fromParsed(p: ParsedRequest, vehicles: Vehicle[]): Fields {
  const hint = p.vehicleHint?.toLowerCase().split(" ").filter((w) => w.length > 2) ?? [];
  const vehicle = hint.length ? vehicles.find((v) => hint.some((w) => v.label.toLowerCase().includes(w))) : undefined;
  return {
    fullName: p.fullName ?? "",
    phone: p.phone ?? "",
    email: p.email ?? "",
    address: p.address ?? "",
    companyName: p.companyName ?? "",
    type: p.professional ? "entreprise" : "particulier",
    service: p.service ?? "location",
    origin: p.origin ?? "",
    destination: p.destination ?? "",
    startDate: p.startDate ?? "",
    endDate: p.endDate ?? "",
    seats: p.seats ? String(p.seats) : "",
    passengers: p.passengers ? String(p.passengers) : "",
    vehicleId: vehicle?.id ?? "",
    vehicleHint: p.vehicleHint ?? "",
    withDriver: p.withDriver ?? true,
    conditions: p.requirements.length ? `${p.requirements.join(", ")}.` : "",
    relayedBy: p.relayedBy ?? "",
  };
}

type ExpressProps = { rates: MarketRate[]; history: PriceHistory; vehicles: Vehicle[]; taxRate: number; partnerClause: string; canSaveDefaults: boolean };

export function ExpressQuote(props: ExpressProps) {
  return (
    <ActionForm action={quoteFromExpress} className="space-y-6">
      <ExpressBody {...props} />
    </ActionForm>
  );
}

function ExpressBody({ rates, history, vehicles, taxRate, partnerClause, canSaveDefaults }: ExpressProps) {
  const state = useFormState();
  const [message, setMessage] = useState("");
  const [f, setF] = useState<Fields>(EMPTY);
  const [analysed, setAnalysed] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  const [rateId, setRateId] = useState("");
  const [discount, setDiscount] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("");
  const [km, setKm] = useState("");
  const [deposit, setDeposit] = useState("0");
  const [fuel, setFuel] = useState("");
  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => setF((x) => ({ ...x, [k]: v }));
  const [existing, setExisting] = useState<{ key: string; option: CustomerOption | null }>({ key: "", option: null });
  const [chosen, setChosen] = useState<CustomerOption | null>(null);
  const phoneDigits = digits(f.phone);
  const email = f.email.trim().toLowerCase();
  const lookup = { phone: phoneDigits.length >= 9 ? phoneDigits : "", email: /^\S+@\S+\.\S+$/.test(email) ? email : "" };
  const lookupKey = lookup.phone || lookup.email ? `${lookup.phone}|${lookup.email}` : "";
  const match = lookupKey && existing.key === lookupKey ? existing.option : null;

  useEffect(() => {
    if (!lookupKey) return;
    const [phone, mail] = lookupKey.split("|");
    let alive = true;
    const t = setTimeout(() => {
      matchCustomer({ phone, email: mail })
        .then((option) => alive && setExisting({ key: lookupKey, option }))
        .catch(() => alive && setExisting({ key: lookupKey, option: null }));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [lookupKey]);

  const analyse = (text = message) => {
    if (!text.trim()) return;
    const p = parseRequest(text);
    const next = fromParsed(p, vehicles);
    setF(next);
    setAnalysed(true);
    setFound(
      [
        p.fullName && "nom",
        p.phone && "téléphone",
        p.email && "e-mail",
        p.address && "adresse",
        p.startDate && "dates",
        (p.seats || p.passengers) && "places",
        p.vehicleHint && "véhicule",
        (p.origin || p.destination) && "trajet",
      ].filter(Boolean) as string[],
    );
    const best = matchRates({ ...p, service: next.service }, rates)[0];
    setRateId(best?.id ?? "");
    setDiscount(null);
    setPrice(best ? String(suggestPrice(best, p.professional).unitPrice) : "");
    setQty("");
  };

  const professional = f.type !== "particulier";
  const nDays = days(f.startDate, f.endDate);
  const req = {
    origin: f.origin || null,
    destination: f.destination || null,
    vehicleHint: vehicles.find((v) => v.id === f.vehicleId)?.label ?? (f.vehicleHint || null),
    service: f.service,
    seats: Number(f.seats) || null,
    days: nDays,
    passengers: Number(f.passengers) || Number(f.seats) || null,
    roundTrip: /aller[\s-]*retour/i.test(message),
  };
  const matches = matchRates(req, rates);
  const rate = matches.find((r) => r.id === rateId) ?? null;
  const discountPct = discount === null ? (rate?.proDiscountPct ?? 0) : Number(discount) || 0;
  const suggestion = rate ? suggestPrice(rate, professional, discountPct) : null;
  const unit = UNIT_OF[f.service];
  const quantity = Number(qty) || quantityFor(unit, req);
  const unitPrice = Number(price.replace(/[\s.]/g, "")) || 0;
  const subtotal = unitPrice * quantity;
  const tax = Math.round((subtotal * taxRate) / 100);

  const vehicle = vehicles.find((v) => v.id === f.vehicleId);
  const cost =
    vehicle?.profile && f.service === "location"
      ? simulate(vehicle.profile, { days: nDays ?? 1, km: Number(km) || 0, zone: /dakar/i.test(f.destination || f.origin) ? "dakar" : "hors_dakar", withDriver: f.withDriver, extras: [], marginPct: vehicle.profile.minMarginPct, roundTo: 500 })
      : null;
  const costFloorPerDay = cost ? cost.dayPrice : null;

  const key = routeKey(f.origin || null, f.destination || null);
  const reverse = routeKey(f.destination || null, f.origin || null);
  const placesHere = f.origin && f.destination ? history.places.filter((h) => [key, reverse].includes(routeKey(h.pickup, h.destination))) : [];
  const placesAvg = placesHere.length ? Math.round(placesHere.reduce((s, h) => s + h.unitPrice * h.quantity, 0) / placesHere.reduce((s, h) => s + h.quantity, 0)) : null;
  const pastQuotes = f.origin || f.destination ? history.quotes.filter((q) => q.service === f.service && [key, reverse].includes(routeKey(q.origin, q.destination))).slice(0, 5) : [];

  const pick = (r: MarketRate) => {
    setRateId(r.id);
    setDiscount(null);
    setPrice(String(suggestPrice(r, professional).unitPrice));
  };

  return (
    <>
      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <ClipboardPaste className="size-4 text-gold" /> 1. Collez la demande du client
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">WhatsApp, e-mail ou SMS, tel quel. Les informations trouvées remplissent la fiche ; rien n&apos;est inventé, vous complétez le reste.</p>
        <Textarea
          name="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (!message.trim() && text) setTimeout(() => analyse(text), 0);
          }}
          placeholder={"Collez ici le message, par exemple :\nLocation minibus 14 places du 14 au 24/01, circuit Dakar\nNom : …  Tél : …"}
          className="mt-3 min-h-40 rounded-lg bg-white text-base md:text-sm"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => analyse()} disabled={!message.trim()} className="h-11 px-5 font-semibold">
            <Sparkles className="size-4" /> Analyser la demande
          </Button>
          {analysed && (
            <p className="text-sm text-muted-foreground">
              {found.length ? `Trouvé : ${found.join(", ")}.` : "Aucune information reconnue : remplissez la fiche à la main."}
            </p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="font-semibold">2. Vérifiez la fiche</h2>
        {f.relayedBy && <p className="mt-1 text-sm text-muted-foreground">Message transmis par {f.relayedBy}.</p>}
        <input type="hidden" name="relayedBy" value={f.relayedBy} />
        <CustomerField name="customerPick" label="Fiche existante (facultatif)" hint="Cherchez par nom, société ou téléphone si le client est déjà dans le carnet." create={false} className="mt-4 max-w-xl" onChange={setChosen} />
        {(chosen ?? match) && <input type="hidden" name="customerId" value={(chosen ?? match)!.value} />}
        {chosen ? (
          <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            Le devis sera rattaché à la fiche <strong>{chosen.label}</strong> ({chosen.status === "client" ? "client" : "prospect"}).
          </p>
        ) : match ? (
          <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {match.status === "client" ? "Client" : "Prospect"} déjà enregistré : <strong>{match.label}</strong>. Le devis lui sera rattaché.
          </p>
        ) : (
          analysed && f.fullName && <p className="mt-3 rounded-lg bg-mist p-3 text-sm">Nouveau contact : il sera enregistré comme prospect.</p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Nom du client" name="fullName" value={f.fullName} onChange={(v) => set("fullName", v)} required={!chosen} error={state?.errors?.fullName} />
          <Field label="Téléphone" name="phone" value={f.phone} onChange={(v) => set("phone", v)} inputMode="tel" error={state?.errors?.phone} />
          <Field label="E-mail" name="email" value={f.email} onChange={(v) => set("email", v)} inputMode="email" error={state?.errors?.email} />
          <Field label="Adresse" name="address" value={f.address} onChange={(v) => set("address", v)} />
          <Select label="Type de client" name="type" value={f.type} onChange={(v) => set("type", v)} options={ACCOUNT_TYPES} hint={professional ? "Client professionnel : remise proposée." : undefined} />
          <Field label="Société (facultatif)" name="companyName" value={f.companyName} onChange={(v) => set("companyName", v)} />
          <Select label="Prestation" name="service" value={f.service} onChange={(v) => set("service", v as ServiceKind)} options={SERVICE_OPTIONS} className="sm:col-span-2 lg:col-span-1" />
          <Field label={f.service === "location" ? "Départ ou ville" : "Départ"} name="origin" value={f.origin} onChange={(v) => set("origin", v)} />
          <Field label={f.service === "location" ? "Circuit ou zone" : "Arrivée"} name="destination" value={f.destination} onChange={(v) => set("destination", v)} />
          <Field label="Du" name="startDate" type="date" value={f.startDate} onChange={(v) => set("startDate", v)} error={state?.errors?.startDate} />
          <Field label="Au" name="endDate" type="date" value={f.endDate} onChange={(v) => set("endDate", v)} hint={nDays ? `${nDays} jour${nDays > 1 ? "s" : ""}` : undefined} error={state?.errors?.endDate} />
          <Field label={f.service === "places" ? "Nombre de places" : "Places du véhicule"} name="seats" value={f.seats} onChange={(v) => set("seats", v)} inputMode="numeric" />
          <Select
            label="Véhicule de la flotte"
            name="vehicleId"
            value={f.vehicleId}
            onChange={(v) => set("vehicleId", v)}
            options={[{ value: "", label: f.vehicleHint ? `Non choisi (demandé : ${f.vehicleHint})` : "Non choisi" }, ...vehicles.map((v) => ({ value: v.id, label: v.label }))]}
          />
          <input type="hidden" name="vehicleHint" value={f.vehicleHint} />
          <label className="flex items-center gap-3 self-end rounded-lg border border-input bg-white p-3 text-sm has-[:checked]:border-gold has-[:checked]:bg-accent">
            <input type="checkbox" name="withDriver" checked={f.withDriver} onChange={(e) => set("withDriver", e.target.checked)} className="size-4 accent-[#C99A32]" />
            Avec chauffeur
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="font-semibold">3. Fixez le prix</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Store className="size-4 text-gold" /> Prix du marché
            </p>
            {rates.length === 0 ? (
              <p className="rounded-lg bg-mist p-3 text-sm text-muted-foreground">
                La grille est vide. Ajoutez vos prix observés dans <Link href="/admin/devis/marche" className="text-gold underline">Prix du marché</Link> pour obtenir une suggestion.
              </p>
            ) : matches.length === 0 ? (
              <p className="rounded-lg bg-mist p-3 text-sm text-muted-foreground">Aucune référence pour ce trajet ou ce véhicule. Choisissez le prix vous-même ou complétez la grille.</p>
            ) : (
              <ul className="space-y-2">
                {matches.slice(0, 4).map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => pick(r)} className={cn("w-full rounded-xl border p-3 text-left text-sm", r.id === rateId ? "border-gold bg-accent" : "border-border hover:border-gold/60")}>
                      <span className="block font-medium">{r.label}</span>
                      <span className="block">
                        {fcfa(r.minPrice)} à {fcfa(r.maxPrice)} {marketUnitLabel(r.unit)}
                      </span>
                      <span className="block text-xs text-muted-foreground">{[r.source, r.observedAt ? `relevé du ${fdate(r.observedAt)}` : null].filter(Boolean).join(" · ") || "Source non renseignée"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <input type="hidden" name="marketRateId" value={rate?.id ?? ""} />
          </div>

          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium">
              <History className="size-4 text-gold" /> Vos prix pratiqués
            </p>
            {placesAvg !== null && (
              <p className="rounded-lg bg-mist p-3 text-sm">
                Places vendues sur ce trajet : <strong>{fcfa(placesAvg)}</strong> en moyenne ({placesHere.reduce((s, h) => s + h.quantity, 0)} places, 12 derniers mois).
              </p>
            )}
            {pastQuotes.length > 0 && (
              <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                {pastQuotes.map((q) => (
                  <li key={q.number} className="flex justify-between gap-2 px-3 py-2">
                    <span>
                      {q.number} <span className="text-xs text-muted-foreground">{q.professional ? "pro" : "standard"}</span>
                    </span>
                    <span>{fcfa(q.unitPrice)}</span>
                  </li>
                ))}
              </ul>
            )}
            {cost && costFloorPerDay !== null && (
              <div className="rounded-lg bg-mist p-3 text-sm">
                <p>
                  Coût réel de {vehicle?.label} : plancher <strong>{fcfa(costFloorPerDay)}</strong> HT par jour (marge minimale {vehicle?.profile?.minMarginPct} %).
                </p>
                {(vehicle?.profile?.dayPriceDakar || vehicle?.profile?.dayPriceOutside) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Location sèche (sans carburant) :</span>
                    {(
                      [
                        ["Dakar", vehicle.profile.dayPriceDakar],
                        ["hors Dakar", vehicle.profile.dayPriceOutside],
                      ] as const
                    ).map(([zone, p]) =>
                      p ? (
                        <Button key={zone} type="button" size="sm" variant="outline" className="h-7 bg-white text-xs" onClick={() => {
                          setPrice(String(p));
                          setFuel("client");
                        }}>
                          {zone} {fcfa(p)}
                        </Button>
                      ) : null,
                    )}
                  </div>
                )}
                <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  Km estimés
                  <Input value={km} onChange={(e) => setKm(e.target.value)} inputMode="numeric" className="h-8 w-24 bg-white" />
                </label>
              </div>
            )}
            {placesAvg === null && pastQuotes.length === 0 && !cost && <p className="rounded-lg bg-mist p-3 text-sm text-muted-foreground">Pas encore d&apos;historique pour ce trajet{f.vehicleId ? "" : " ; choisissez un véhicule paramétré pour voir son coût réel"}.</p>}
          </div>

          <div className="space-y-3">
            {rate && professional && (
              <Field label="Remise professionnelle (%)" name="discountPct" value={discount ?? String(rate.proDiscountPct)} onChange={(v) => {
                setDiscount(v);
                setPrice(String(suggestPrice(rate, true, Number(v) || 0).unitPrice));
              }} inputMode="numeric" hint={suggestion ? `Prix conseillé : ${fcfa(suggestion.unitPrice)} au lieu de ${fcfa(rate.maxPrice)}.` : undefined} />
            )}
            {!(rate && professional) && <input type="hidden" name="discountPct" value="0" />}
            <input type="hidden" name="professional" value={professional ? "on" : ""} />
            <Field label={`Prix unitaire HT retenu (${marketUnitLabel(unit)})`} name="unitPrice" value={price} onChange={setPrice} inputMode="numeric" required error={state?.errors?.unitPrice} />
            <Field label="Quantité" name="quantity" value={qty || String(quantity)} onChange={setQty} inputMode="numeric" error={state?.errors?.quantity} hint={unit === "jour" ? "Nombre de jours" : unit === "place" ? "Nombre de places" : "Nombre de trajets"} />
            {rate && unitPrice > 0 && unitPrice < rate.minPrice && (
              <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle className="size-4 shrink-0" /> Sous le prix bas du marché ({fcfa(rate.minPrice)}).
              </p>
            )}
            {costFloorPerDay !== null && unit === "jour" && unitPrice > 0 && unitPrice < costFloorPerDay && (
              <p className="flex gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                <AlertTriangle className="size-4 shrink-0" /> Sous le plancher de coût du véhicule ({fcfa(costFloorPerDay)} par jour).
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-white p-4 md:p-5">
        <h2 className="font-semibold">4. Conditions et création</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Select label="Carburant" name="fuel" value={fuel} onChange={setFuel} options={[{ value: "", label: "Ne rien indiquer" }, { value: "inclus", label: "Inclus" }, { value: "client", label: "À la charge du client" }]} />
          <Select label="Acompte" name="depositPct" value={deposit} onChange={setDeposit} options={[{ value: "0", label: "Aucun" }, { value: "30", label: "30 % à la commande" }, { value: "50", label: "50 % à la commande" }]} />
          <FormField label="Conditions visibles sur le devis" name="conditions" className="sm:col-span-2">
            <Textarea id="conditions" name="conditions" value={f.conditions} onChange={(e) => set("conditions", e.target.value)} className="min-h-20 rounded-lg bg-white text-base md:text-sm" />
          </FormField>
          <PartnerClause defaultText={partnerClause} canSave={canSaveDefaults} className="sm:col-span-2" />
        </div>
        <div className="mt-5 flex flex-col gap-3 rounded-xl bg-mist p-4 sm:flex-row sm:items-center sm:justify-between">
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Total HT</dt>
              <dd className="font-semibold">{fcfa(subtotal)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">TVA {taxRate} %</dt>
              <dd className="font-semibold">{fcfa(tax)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Total TTC</dt>
              <dd className="font-semibold">{fcfa(subtotal + tax)}</dd>
            </div>
          </dl>
          <SubmitButton pendingLabel="Création du devis…">Créer le devis brouillon</SubmitButton>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Le devis reste un brouillon : vous le relisez avant de l&apos;envoyer au client.</p>
      </section>
    </>
  );
}

function Field({ label, name, value, onChange, error, hint, required, className, ...props }: { label: string; name: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; required?: boolean; className?: string } & Omit<React.ComponentProps<"input">, "value" | "onChange" | "name">) {
  return (
    <FormField label={label} name={name} htmlFor={`x-${name}`} error={error} hint={hint} required={required} className={className}>
      <Input id={`x-${name}`} name={name} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined} className="h-11 rounded-lg bg-white text-base md:text-[0.95rem]" {...props} />
    </FormField>
  );
}

function Select({ label, name, value, onChange, options, hint, className }: { label: string; name: string; value: string; onChange: (v: string) => void; options: readonly { value: string; label: string }[]; hint?: string; className?: string }) {
  return (
    <FormField label={label} name={name} htmlFor={`x-${name}`} hint={hint} className={className}>
      <select id={`x-${name}`} name={name} value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-white px-3 text-base md:text-[0.95rem]">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}
