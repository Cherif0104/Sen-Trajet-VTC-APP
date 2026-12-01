"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  ActionForm,
  CheckboxField,
  SelectField,
  SubmitButton,
  TextAreaField,
  TextField,
} from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  quoteFromSimulation,
  savePricingProfile,
} from "@/server/actions/pricing";
import { ACCOUNT_TYPES } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { simulate, type PricingProfile } from "@/lib/pricing";

type Profile = PricingProfile & { notes?: string | null; dayPriceDakar?: number | null; dayPriceOutside?: number | null };

export function PricingProfileForm({
  vehicleId,
  profile,
  hints,
}: {
  vehicleId: string;
  profile: Profile | null;
  hints: { vehicleCost?: string; fuel?: string };
}) {
  return (
    <ActionForm action={savePricingProfile} className="space-y-3">
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <TextField
          name="vehicleCostPerDay"
          type="number"
          inputMode="numeric"
          min={1}
          label="Coût du véhicule par jour (FCFA)"
          hint={
            hints.vehicleCost ??
            "Loyer, forfait propriétaire ou amortissement, ramené à la journée."
          }
          defaultValue={profile?.vehicleCostPerDay}
          required
        />
        <TextField
          name="driverCostPerDay"
          type="number"
          inputMode="numeric"
          min={0}
          label="Coût du chauffeur par jour (FCFA)"
          hint="Salaire journalier, primes et repas."
          defaultValue={profile?.driverCostPerDay}
        />
        <TextField
          name="fuelCostPerKm"
          inputMode="decimal"
          label="Carburant par km (FCFA)"
          hint={hints.fuel ?? "Prix du litre × consommation aux 100 km ÷ 100."}
          defaultValue={profile?.fuelCostPerKm}
          required
        />
        <TextField
          name="maintenanceCostPerKm"
          inputMode="decimal"
          label="Entretien et pneus par km (FCFA)"
          defaultValue={profile?.maintenanceCostPerKm}
        />
        <TextField
          name="includedKmPerDayDakar"
          type="number"
          inputMode="numeric"
          min={0}
          label="Km inclus par jour — Dakar"
          defaultValue={profile?.includedKmPerDayDakar}
        />
        <TextField
          name="includedKmPerDayOutside"
          type="number"
          inputMode="numeric"
          min={0}
          label="Km inclus par jour — hors Dakar"
          hint="Votre grille : 210 km par jour hors Dakar."
          defaultValue={profile?.includedKmPerDayOutside}
        />
        <TextField
          name="extraKmPrice"
          type="number"
          inputMode="numeric"
          min={0}
          label="Prix du km supplémentaire HT (FCFA)"
          hint="Vide : coût du km majoré de la marge."
          defaultValue={profile?.extraKmPrice}
        />
        <TextField
          name="dayPriceDakar"
          type="number"
          inputMode="numeric"
          min={0}
          label="Location sèche par jour — Dakar (HT)"
          hint="Prix de vente sans carburant ni frais de route. Vide : formule non proposée."
          defaultValue={profile?.dayPriceDakar}
        />
        <TextField
          name="dayPriceOutside"
          type="number"
          inputMode="numeric"
          min={0}
          label="Location sèche par jour — hors Dakar (HT)"
          hint="Carburant, péages et frais du chauffeur à la charge du client."
          defaultValue={profile?.dayPriceOutside}
        />
        <TextField
          name="minMarginPct"
          type="number"
          inputMode="numeric"
          min={0}
          max={89}
          label="Marge minimale (%)"
          hint="Sur le prix de vente : prix = coût ÷ (1 − marge)."
          defaultValue={profile?.minMarginPct ?? 20}
        />
        <TextField
          name="targetMarginPct"
          type="number"
          inputMode="numeric"
          min={0}
          max={89}
          label="Marge cible (%)"
          defaultValue={profile?.targetMarginPct ?? 30}
        />
      </div>
      <TextAreaField
        name="notes"
        label="Hypothèses (facultatif)"
        rows={2}
        placeholder="Ex. gasoil à 755 FCFA/l, 13,8 l aux 100 km"
        defaultValue={profile?.notes ?? ""}
        className="[&_textarea]:min-h-16"
      />
      <SubmitButton>Enregistrer les paramètres</SubmitButton>
    </ActionForm>
  );
}

type Vehicle = { id: string; label: string; profile: Profile | null };
type Customer = { value: string; label: string };

const ROUNDING = [
  { value: "0", label: "Aucun arrondi" },
  { value: "500", label: "Au 500 FCFA supérieur" },
  { value: "1000", label: "Au millier supérieur" },
  { value: "5000", label: "Aux 5 000 FCFA supérieurs" },
];

export function QuoteSimulator({
  vehicles,
  customers,
  taxRate,
  initialVehicleId,
  initialCustomerId,
}: {
  vehicles: Vehicle[];
  customers: Customer[];
  taxRate: number;
  initialVehicleId?: string;
  initialCustomerId?: string;
}) {
  const ready = vehicles.filter((v) => v.profile);
  const [vehicleId, setVehicleId] = useState(ready.find((v) => v.id === initialVehicleId)?.id ?? ready[0]?.id ?? "");
  const profile = ready.find((v) => v.id === vehicleId)?.profile ?? null;
  const [days, setDays] = useState("1");
  const [km, setKm] = useState("");
  const [zone, setZone] = useState<"dakar" | "hors_dakar">("hors_dakar");
  const [withDriver, setWithDriver] = useState(true);
  const [marginMode, setMarginMode] = useState<"target" | "min" | "custom">(
    "target",
  );
  const [customMargin, setCustomMargin] = useState("");
  const [roundTo, setRoundTo] = useState("1000");
  const [extras, setExtras] = useState<
    { key: number; label: string; amount: string }[]
  >([]);
  const [existing, setExisting] = useState(true);

  const marginPct = profile
    ? marginMode === "target"
      ? profile.targetMarginPct
      : marginMode === "min"
        ? profile.minMarginPct
        : Number(customMargin) || 0
    : 0;
  const sim = profile
    ? simulate(profile, {
        days: Number(days) || 1,
        km: Number(km) || 0,
        zone,
        withDriver,
        extras: extras.map((e) => ({
          label: e.label,
          amount: Number(e.amount.replace(/\D/g, "")) || 0,
        })),
        marginPct,
        roundTo: Number(roundTo),
      })
    : null;
  const tax = sim ? Math.round((sim.subtotal * taxRate) / 100) : 0;
  const below = profile && marginPct < profile.minMarginPct;

  if (!ready.length) {
    return (
      <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
        Aucun véhicule n&apos;a encore de paramètres tarifaires. Renseignez
        d&apos;abord les coûts réels d&apos;au moins un véhicule dans «
        Paramètres tarifaires » : le simulateur ne fabrique aucun prix sans eux.
      </p>
    );
  }

  return (
    <ActionForm
      action={quoteFromSimulation}
      className="grid gap-6 lg:grid-cols-[1.2fr_1fr]"
    >
      <div className="space-y-5">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">1. La prestation</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              name="vehicleId"
              label="Véhicule"
              options={ready.map((v) => ({ value: v.id, label: v.label }))}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="sm:col-span-2"
            />
            <SelectField
              name="zone"
              label="Zone"
              options={[
                { value: "hors_dakar", label: "Hors Dakar" },
                { value: "dakar", label: "Dakar et environs" },
              ]}
              value={zone}
              onChange={(e) =>
                setZone(e.target.value as "dakar" | "hors_dakar")
              }
            />
            <TextField
              name="days"
              type="number"
              inputMode="numeric"
              min={1}
              label="Nombre de jours"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              required
            />
            <TextField
              name="km"
              type="number"
              inputMode="numeric"
              min={0}
              label="Kilomètres estimés (total)"
              placeholder="Ex. 540 pour Dakar – Saint-Louis aller-retour"
              value={km}
              onChange={(e) => setKm(e.target.value)}
              required
            />
            <label className="flex items-center gap-2 self-end rounded-lg border border-input bg-white p-3 text-sm">
              <input
                type="checkbox"
                name="withDriver"
                checked={withDriver}
                onChange={(e) => setWithDriver(e.target.checked)}
                className="size-4 accent-[#C99A32]"
              />
              Avec chauffeur
            </label>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Frais refacturés au coût (péages, hébergement du chauffeur, bac…)
            </p>
            {extras.map((e) => (
              <div key={e.key} className="flex gap-2">
                <Input
                  name="extra_label"
                  value={e.label}
                  onChange={(ev) =>
                    setExtras((l) =>
                      l.map((x) =>
                        x.key === e.key ? { ...x, label: ev.target.value } : x,
                      ),
                    )
                  }
                  placeholder="Libellé"
                  className="h-10 bg-white"
                  aria-label="Libellé du frais"
                />
                <Input
                  name="extra_amount"
                  value={e.amount}
                  onChange={(ev) =>
                    setExtras((l) =>
                      l.map((x) =>
                        x.key === e.key ? { ...x, amount: ev.target.value } : x,
                      ),
                    )
                  }
                  inputMode="numeric"
                  placeholder="FCFA"
                  className="h-10 w-32 bg-white"
                  aria-label="Montant du frais"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-10"
                  aria-label="Retirer"
                  onClick={() =>
                    setExtras((l) => l.filter((x) => x.key !== e.key))
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setExtras((l) => [
                  ...l,
                  { key: Date.now(), label: "", amount: "" },
                ])
              }
            >
              <Plus className="size-4" /> Ajouter un frais
            </Button>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold">2. Le prix</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["target", "min", "custom"] as const).map((m) => (
              <label
                key={m}
                className="flex cursor-pointer flex-col rounded-lg border border-input bg-white p-3 text-sm has-[:checked]:border-gold has-[:checked]:bg-accent"
              >
                <span className="flex items-center gap-2 font-medium">
                  <input
                    type="radio"
                    name="marginMode"
                    checked={marginMode === m}
                    onChange={() => setMarginMode(m)}
                    className="accent-[#C99A32]"
                  />
                  {m === "target"
                    ? "Marge cible"
                    : m === "min"
                      ? "Marge minimale"
                      : "Autre marge"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {m === "target"
                    ? `${profile?.targetMarginPct} %`
                    : m === "min"
                      ? `${profile?.minMarginPct} % (prix plancher commercial)`
                      : "À négocier"}
                </span>
              </label>
            ))}
          </div>
          <input type="hidden" name="marginPct" value={marginPct} />
          <div className="grid gap-3 sm:grid-cols-2">
            {marginMode === "custom" && (
              <TextField
                name="customMargin"
                type="number"
                inputMode="numeric"
                min={0}
                max={89}
                label="Marge (%)"
                value={customMargin}
                onChange={(e) => setCustomMargin(e.target.value)}
              />
            )}
            <SelectField
              name="roundTo"
              label="Arrondi du prix par jour"
              options={ROUNDING}
              value={roundTo}
              onChange={(e) => setRoundTo(e.target.value)}
            />
          </div>
          {below && (
            <CheckboxField
              name="allowBelowMin"
              label="J'accepte une marge réduite"
              hint={`En dessous de la marge minimale de ${profile?.minMarginPct} %.`}
            />
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold">3. Le client</h2>
          <div className="flex gap-2 text-sm">
            <Button
              type="button"
              size="sm"
              variant={existing ? "default" : "outline"}
              onClick={() => setExisting(true)}
            >
              Client existant
            </Button>
            <Button
              type="button"
              size="sm"
              variant={existing ? "outline" : "default"}
              onClick={() => setExisting(false)}
            >
              Nouveau prospect
            </Button>
          </div>
          {existing ? (
            <SelectField
              name="customerId"
              label="Client ou prospect"
              options={customers}
              placeholder="Choisir"
              defaultValue={initialCustomerId ?? ""}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField name="fullName" label="Nom et prénom" required />
              <SelectField
                name="type"
                label="Type"
                options={ACCOUNT_TYPES}
                defaultValue="particulier"
              />
              <TextField
                name="phone"
                type="tel"
                label="Téléphone"
                placeholder="77 000 00 00"
              />
              <TextField name="email" type="email" label="E-mail" />
              <TextField name="companyName" label="Structure (facultatif)" />
              <TextField name="city" label="Ville" />
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Enregistré comme prospect dans le CRM. Il devient client
                automatiquement dès que le devis est accepté.
              </p>
            </div>
          )}
        </section>
      </div>

      <aside className="h-fit space-y-4 rounded-2xl border border-border bg-mist p-5 lg:sticky lg:top-24">
        <h2 className="text-sm font-semibold">Résultat</h2>
        {sim && (
          <>
            <dl className="space-y-1.5 text-sm">
              <Row
                label={`Forfait : ${sim.days} jour${sim.days > 1 ? "s" : ""} × ${fcfa(sim.dayPrice)}`}
                value={fcfa(sim.dayPrice * sim.days)}
              />
              <Row label={`Km inclus : ${sim.includedKm} km`} value="" muted />
              {sim.extraKm > 0 && (
                <Row
                  label={`Km supplémentaires : ${sim.extraKm} × ${fcfa(sim.extraKmUnit)}`}
                  value={fcfa(sim.extraKm * sim.extraKmUnit)}
                />
              )}
              {sim.extrasTotal > 0 && (
                <Row label="Frais refacturés" value={fcfa(sim.extrasTotal)} />
              )}
              <Row label="Total HT" value={fcfa(sim.subtotal)} strong />
              <Row label={`TVA ${taxRate} %`} value={fcfa(tax)} muted />
              <div className="flex justify-between border-t border-border pt-2 text-lg font-semibold">
                <span>Total TTC</span>
                <span>{fcfa(sim.subtotal + tax)}</span>
              </div>
            </dl>
            <div className="space-y-1.5 rounded-xl bg-white p-3 text-xs">
              <p className="font-semibold text-graphite">
                Usage interne : ne figure pas sur le devis
              </p>
              <Row
                label="Coût véhicule"
                value={fcfa(sim.costs.vehicle)}
                muted
              />
              {sim.costs.driver > 0 && (
                <Row
                  label="Coût chauffeur"
                  value={fcfa(sim.costs.driver)}
                  muted
                />
              )}
              <Row label="Carburant" value={fcfa(sim.costs.fuel)} muted />
              {sim.costs.maintenance > 0 && (
                <Row
                  label="Entretien"
                  value={fcfa(sim.costs.maintenance)}
                  muted
                />
              )}
              <Row
                label="Coût total estimé"
                value={fcfa(sim.totalCost)}
                strong
              />
              <Row
                label="Marge estimée"
                value={`${fcfa(sim.margin)} (${String(sim.marginPct).replace(".", ",")} %)`}
                strong
              />
              <p className="pt-1 text-muted-foreground">
                Plancher à {profile?.minMarginPct} % : {fcfa(sim.minPrice)} HT ·
                cible à {profile?.targetMarginPct} % : {fcfa(sim.targetPrice)}{" "}
                HT (forfait hors km supplémentaires et frais).
              </p>
            </div>
          </>
        )}
        <SubmitButton className="w-full" pendingLabel="Création du devis…">
          Générer le devis
        </SubmitButton>
        <p className="text-xs text-muted-foreground">
          Le devis est créé en brouillon : relisez-le, puis envoyez-le au client
          depuis sa fiche.
        </p>
      </aside>
    </ActionForm>
  );
}

function Row({
  label,
  value,
  muted,
  strong,
}: {
  label: string;
  value: string;
  muted?: boolean;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-3 ${muted ? "text-muted-foreground" : ""} ${strong ? "font-semibold" : ""}`}
    >
      <dt>{label}</dt>
      <dd className="whitespace-nowrap">{value}</dd>
    </div>
  );
}
