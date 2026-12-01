"use client";

import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ProofFields } from "@/components/app/proof-fields";
import { saveExpense } from "@/server/actions/admin-finance";
import { EXPENSE_CATEGORIES } from "@/lib/domain";

type Opt = { value: string; label: string };

/** Dépense de l'entreprise (finances) ou note de frais du personnel : toujours avec preuve, toujours validée par le N+1. */
export function ExpenseForm({ finance, vehicles = [], suppliers = [], employees = [] }: { finance: boolean; vehicles?: Opt[]; suppliers?: Opt[]; employees?: Opt[] }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ActionForm action={saveExpense} className="space-y-4" resetOnSuccess>
      <TextField name="label" label="Libellé" required placeholder={finance ? "Ex. Plein carburant Hiace" : "Ex. Repas mission Kédougou"} />
      <div className="grid gap-4 sm:grid-cols-2">
        {finance && <SelectField name="category" label="Catégorie" options={EXPENSE_CATEGORIES} defaultValue="carburant" />}
        <TextField name="spentAt" type="date" label="Date" defaultValue={today} max={today} />
        <TextField name="amountHt" type="number" min={1} label={finance ? "Montant HT" : "Montant (FCFA)"} required />
        {finance && <TextField name="taxAmount" type="number" min={0} label="TVA" defaultValue={0} />}
        {vehicles.length > 0 && <SelectField name="vehicleId" create="vehicule" label="Véhicule concerné" options={vehicles} placeholder="Aucun" />}
        {finance && <SelectField name="supplierId" create="fournisseur" label="Fournisseur enregistré" options={suppliers} placeholder="Aucun" />}
        {finance && <TextField name="supplier" label="Autre fournisseur (texte libre)" />}
        {finance && employees.length > 0 && <SelectField name="employeeId" label="Membre du personnel concerné" options={employees} placeholder="Aucun" />}
      </div>
      <ProofFields methodName="method" defaultMethod={finance ? "wave" : "especes"} />
      <TextAreaField name="notes" label="Précisions" rows={2} />
      <SubmitButton className="w-full">{finance ? "Enregistrer la dépense" : "Envoyer la note de frais"}</SubmitButton>
    </ActionForm>
  );
}
