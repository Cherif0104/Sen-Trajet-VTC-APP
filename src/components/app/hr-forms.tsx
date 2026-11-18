"use client";

import { FileInput } from "@/components/file-input";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ProofFields } from "@/components/app/proof-fields";
import { requestAdvance, requestLeave } from "@/server/actions/admin-hr";
import type { ActionState } from "@/lib/action-state";
import { LEAVE_TYPES } from "@/lib/domain";

export function LeaveRequestForm({ employeeId }: { employeeId?: string }) {
  return (
    <ActionForm action={requestLeave} className="space-y-3" resetOnSuccess>
      {employeeId && <input type="hidden" name="employeeId" value={employeeId} />}
      <SelectField name="type" label="Type d'absence" options={LEAVE_TYPES} defaultValue="conge_annuel" />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="startDate" type="date" label="Du" required />
        <TextField name="endDate" type="date" label="Au (inclus)" required />
      </div>
      <TextAreaField name="reason" label="Motif" rows={2} />
      <FileInput name="file" label="Justificatif (certificat médical…)" hint="Facultatif selon le type d'absence." />
      <SubmitButton className="w-full">Envoyer la demande</SubmitButton>
    </ActionForm>
  );
}

export function AdvanceRequestForm({ employeeId }: { employeeId?: string }) {
  return (
    <ActionForm action={requestAdvance} className="space-y-3" resetOnSuccess>
      {employeeId && <input type="hidden" name="employeeId" value={employeeId} />}
      <TextField name="amount" type="number" min={1} label="Montant demandé (FCFA)" required />
      <TextAreaField name="reason" label="Motif" rows={2} />
      <SubmitButton className="w-full" variant="outline">
        Demander l&apos;avance
      </SubmitButton>
    </ActionForm>
  );
}

/** Versement (avance, salaire) : date + moyen + preuve obligatoire. */
export function PayWithProofForm({ action, id, label, defaultMethod }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; id: string; label: string; defaultMethod?: string | null }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:border-gold">{label}</summary>
      <ActionForm action={action} className="mt-2 space-y-3 rounded-lg border border-border bg-white p-3">
        <input type="hidden" name="id" value={id} />
        <TextField name="paidAt" type="date" label="Payé le" defaultValue={today} />
        <ProofFields defaultMethod={defaultMethod ?? "wave"} />
        <SubmitButton className="w-full">Enregistrer le versement</SubmitButton>
      </ActionForm>
    </details>
  );
}
