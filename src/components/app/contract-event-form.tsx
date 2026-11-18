"use client";

import { FileInput } from "@/components/file-input";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { addContractEvent } from "@/server/actions/admin-finance";
import { CONTRACT_EVENT_KINDS } from "@/lib/domain";

export function ContractEventForm({ contractId }: { contractId: string }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ActionForm action={addContractEvent} className="space-y-3 border-t border-border pt-4" resetOnSuccess>
      <input type="hidden" name="contractId" value={contractId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField name="kind" label="Étape" options={CONTRACT_EVENT_KINDS} defaultValue="note" />
        <TextField name="eventDate" type="date" label="Date" defaultValue={today} />
      </div>
      <TextField name="title" label="Intitulé" required placeholder="Ex. Avenant n°1 — assurance transport de personnes" />
      <TextAreaField name="description" label="Détails" rows={2} />
      <FileInput name="file" label="Pièce (avenant signé, PV, courrier…)" hint="PDF, JPG ou PNG, 3,5 Mo maximum." />
      <SubmitButton className="w-full">Ajouter au suivi</SubmitButton>
    </ActionForm>
  );
}
