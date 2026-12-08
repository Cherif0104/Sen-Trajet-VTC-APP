import { FileInput } from "@/components/file-input";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { saveContract } from "@/server/actions/admin-finance";
import { CONTRACT_STATUSES, CONTRACT_TYPES } from "@/lib/domain";
import type { schema } from "@/server/db";
import { CustomerField } from "@/components/app/customer-field";

type Opt = { value: string; label: string };

export function ContractForm({
  contract,
  options,
  defaults = {},
}: {
  contract?: typeof schema.contracts.$inferSelect;
  options: { owners: Opt[]; vehicles: Opt[]; suppliers: Opt[]; employees: Opt[] };
  defaults?: { type?: string; ownerId?: string; customerId?: string; supplierId?: string; vehicleId?: string; employeeId?: string; title?: string; amount?: number; terms?: string; officialDocumentId?: string };
}) {
  const c = contract;
  return (
    <ActionForm action={saveContract} className="space-y-4">
      {c && <input type="hidden" name="id" value={c.id} />}
      {!c && defaults.officialDocumentId && <input type="hidden" name="officialDocumentId" value={defaults.officialDocumentId} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="type" label="Type de contrat" options={CONTRACT_TYPES} defaultValue={c?.type ?? defaults.type ?? "client"} />
        <SelectField name="status" label="Statut" options={CONTRACT_STATUSES} defaultValue={c?.status ?? "brouillon"} />
        <TextField name="title" label="Intitulé" required defaultValue={c?.title ?? defaults.title} placeholder="Ex. Contrat de mise à disposition — Toyota Hiace" className="sm:col-span-2" />
        <CustomerField label="Client (contrat client ou corporate)" defaultValue={c?.customerId ?? defaults.customerId} />
        <SelectField name="ownerId" create="proprietaire" label="Propriétaire (partenariat)" options={options.owners} placeholder="—" defaultValue={c?.ownerId ?? defaults.ownerId ?? ""} />
        <SelectField name="supplierId" create="fournisseur" label="Fournisseur (location, ou vendeur pour une acquisition)" options={options.suppliers} placeholder="—" defaultValue={c?.supplierId ?? defaults.supplierId ?? ""} />
        <SelectField name="employeeId" label="Salarié (contrat de travail)" options={options.employees} placeholder="—" defaultValue={c?.employeeId ?? defaults.employeeId ?? ""} />
        <SelectField name="vehicleId" create="vehicule" label="Véhicule concerné" options={options.vehicles} placeholder="—" defaultValue={c?.vehicleId ?? defaults.vehicleId ?? ""} />
        <TextField name="amount" type="number" label="Montant de référence ou loyer mensuel (FCFA)" defaultValue={c?.amount ?? defaults.amount} />
        <TextField name="startDate" type="date" label="Début" defaultValue={c?.startDate} />
        <TextField name="endDate" type="date" label="Fin" defaultValue={c?.endDate} />
        <TextField name="paymentDay" type="number" label="Jour d'échéance du loyer (1 à 28)" defaultValue={c?.paymentDay} />
        <TextField name="deposit" type="number" label="Caution (FCFA)" defaultValue={c?.deposit} />
        <TextField name="latePenaltyPerDay" type="number" label="Pénalité de retard par jour (FCFA)" defaultValue={c?.latePenaltyPerDay} />
        <TextField name="usageZone" label="Zone d'utilisation autorisée" defaultValue={c?.usageZone} placeholder="Ex. Territoire national" />
        <TextField name="noticeDays" type="number" min={0} label="Préavis (jours)" defaultValue={c?.noticeDays} hint="Une alerte est levée avant la date limite de préavis." />
      </div>
      <TextAreaField name="terms" label="Conditions principales (résumé interne)" rows={4} defaultValue={c?.terms ?? defaults.terms} />
      <FileInput name="file" label={c?.fileId ? "Remplacer le document signé" : "Document du contrat (PDF ou scan)"} hint="PDF, JPG ou PNG, 3,5 Mo maximum." />
      <CheckboxField
        name="sharedWithParty"
        label="Partager le contrat avec le propriétaire dans son espace"
        hint="Uniquement pour les contrats de type propriétaire : les autres parties n'ont pas d'espace en ligne. Le propriétaire est notifié au premier partage."
        defaultChecked={c?.sharedWithParty}
      />
      <div className="flex justify-end">
        <SubmitButton>{c ? "Enregistrer" : "Créer le contrat"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
