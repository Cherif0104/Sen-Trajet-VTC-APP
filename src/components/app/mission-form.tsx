import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { saveMission } from "@/server/actions/admin-commercial";
import { MISSION_KINDS, MISSION_STATUSES } from "@/lib/domain";
import { CustomerField } from "@/components/app/customer-field";

type Opt = { value: string; label: string };
const local = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 16) : "");

export function MissionForm({
  mission,
  options,
  defaults = {},
}: {
  mission?: {
    id: string;
    kind: string;
    contractId: string | null;
    plannedKm: number | null;
    expectedRevenue: number | null;
    passengers: number | null;
    requestId: string | null;
    quoteId?: string | null;
    customerId: string | null;
    vehicleId: string | null;
    driverId: string | null;
    startAt: Date | null;
    endAt: Date | null;
    pickup: string | null;
    destination: string | null;
    status: string;
    mileageStart: number | null;
    mileageEnd: number | null;
    notes: string | null;
  };
  options: { vehicles: Opt[]; drivers: Opt[]; contracts?: Opt[] };
  defaults?: Partial<{ kind: string; requestId: string; quoteId: string; customerId: string; vehicleId: string; driverId: string; startAt: string; endAt: string; pickup: string; destination: string; notes: string; expectedRevenue: number }>;
}) {
  return (
    <ActionForm action={saveMission} className="space-y-5">
      {mission && <input type="hidden" name="id" value={mission.id} />}
      <input type="hidden" name="requestId" value={mission?.requestId ?? defaults.requestId ?? ""} />
      <input type="hidden" name="quoteId" value={mission?.quoteId ?? defaults.quoteId ?? ""} />
      <div className="grid gap-4 md:grid-cols-2">
        <SelectField name="kind" label="Type d'exploitation" options={MISSION_KINDS} defaultValue={mission?.kind ?? defaults.kind ?? "location"} />
        <SelectField name="contractId" label="Contrat de mise à disposition" options={options.contracts ?? []} placeholder="Aucun (hors contrat)" defaultValue={mission?.contractId ?? ""} hint="Pour les missions d'entreprise : le client du contrat est repris." />
        <CustomerField label="Client" hint="Facultatif pour un voyage commercial sans réservation." defaultValue={mission?.customerId ?? defaults.customerId} />
        <SelectField name="status" label="Statut" options={MISSION_STATUSES} defaultValue={mission?.status ?? "planifiee"} />
        <TextField name="startAt" type="datetime-local" label="Début (heure de Dakar)" required defaultValue={local(mission?.startAt) || defaults.startAt} />
        <TextField name="endAt" type="datetime-local" label="Fin prévue" defaultValue={local(mission?.endAt) || defaults.endAt} />
        <SelectField name="vehicleId" create="vehicule" label="Véhicule" options={options.vehicles} placeholder="À affecter" defaultValue={mission?.vehicleId ?? defaults.vehicleId ?? ""} />
        <SelectField name="driverId" create="chauffeur" label="Chauffeur" options={options.drivers} placeholder="À affecter" defaultValue={mission?.driverId ?? defaults.driverId ?? ""} />
        <TextField name="pickup" label="Prise en charge" defaultValue={mission?.pickup ?? defaults.pickup} />
        <TextField name="destination" label="Destination" defaultValue={mission?.destination ?? defaults.destination} />
        <TextField name="plannedKm" type="number" inputMode="numeric" min={0} label="Kilométrage prévu" defaultValue={mission?.plannedKm} />
        <TextField name="expectedRevenue" type="number" inputMode="numeric" min={0} label="Recette prévue TTC (devis ou estimation)" defaultValue={mission?.expectedRevenue ?? defaults.expectedRevenue} hint="Sert à comparer le prévu et le réellement encaissé." />
        <TextField name="passengers" type="number" inputMode="numeric" min={0} label="Passagers" defaultValue={mission?.passengers} />
        {mission && (
          <>
            <TextField name="mileageStart" type="number" inputMode="numeric" label="Kilométrage au départ" defaultValue={mission.mileageStart} />
            <TextField name="mileageEnd" type="number" inputMode="numeric" label="Kilométrage à l'arrivée" defaultValue={mission.mileageEnd} />
          </>
        )}
      </div>
      <TextAreaField name="notes" label="Consignes pour le chauffeur" rows={3} defaultValue={mission?.notes ?? defaults.notes} />
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Enregistrement…">{mission ? "Enregistrer" : "Planifier la mission"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
