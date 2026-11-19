"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { addOpening } from "@/server/actions/accounting";
import { OPENING_ACCOUNTS, accountLabel } from "@/lib/syscohada";

const ACCOUNT_OPTIONS = OPENING_ACCOUNTS.map((c) => ({ value: c, label: `${c} — ${accountLabel(c)}` }));
const SIDES = [
  { value: "debit", label: "Débit (ce que l'entreprise possède : caisse, banque, créances, véhicules)" },
  { value: "credit", label: "Crédit (capital, emprunts, dettes fournisseurs)" },
];

export function OpeningForm({ defaultDate }: { defaultDate: string }) {
  return (
    <ActionForm action={addOpening} className="space-y-3" resetOnSuccess>
      <SelectField name="accountCode" label="Compte" options={ACCOUNT_OPTIONS} defaultValue="571" required />
      <SelectField name="side" label="Sens" options={SIDES} defaultValue="debit" required />
      <div className="grid grid-cols-2 gap-3">
        <TextField name="amount" type="number" inputMode="numeric" min={1} label="Montant (FCFA)" required />
        <TextField name="entryDate" type="date" label="Date d'ouverture" defaultValue={defaultDate} required />
      </div>
      <TextField name="label" label="Libellé (facultatif)" placeholder="Ex. Caisse au 1er janvier" />
      <SubmitButton className="w-full">Ajouter le solde</SubmitButton>
    </ActionForm>
  );
}
