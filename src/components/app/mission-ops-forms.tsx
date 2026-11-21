"use client";

import { useState } from "react";
import { FileInput } from "@/components/file-input";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { addMissionExpense, addMissionRevenue, closeMission } from "@/server/actions/missions";
import { fcfa } from "@/lib/format";
import { EXPENSE_CATEGORIES, MISSION_EXPENSE_CATEGORIES, PAYMENT_METHODS, REVENUE_KINDS } from "@/lib/domain";

const EXPENSE_OPTIONS = EXPENSE_CATEGORIES.filter((c) => (MISSION_EXPENSE_CATEGORIES as readonly string[]).includes(c.value));

export function RevenueForm({ missionId, defaultKind = "places" }: { missionId: string; defaultKind?: string }) {
  const [method, setMethod] = useState("especes");
  const [total, setTotal] = useState(0);
  const readTotal = (e: React.FormEvent<HTMLDivElement>) => {
    const form = (e.target as HTMLInputElement).form;
    if (!form) return;
    const fd = new FormData(form);
    setTotal((Number(fd.get("quantity")) || 0) * (Number(fd.get("unitPrice")) || 0));
  };
  return (
    <ActionForm action={addMissionRevenue} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="missionId" value={missionId} />
      <div className="grid grid-cols-2 gap-3" onChange={readTotal}>
        <SelectField name="kind" label="Recette" options={REVENUE_KINDS} defaultValue={defaultKind} className="col-span-2" />
        <TextField name="quantity" type="number" inputMode="numeric" min={1} label="Nombre" defaultValue={1} required />
        <TextField name="unitPrice" type="number" inputMode="numeric" min={1} label="Prix unitaire (FCFA)" required />
        <SelectField name="method" label="Encaissé par" options={PAYMENT_METHODS} defaultValue="especes" onChange={(e) => setMethod(e.currentTarget.value)} />
        {method !== "especes" ? <TextField name="paymentReference" label="Référence" required /> : <TextField name="collectedBy" label="Encaissé par (nom)" placeholder="Vous par défaut" />}
      </div>
      {total > 0 && (
        <p className="rounded-lg bg-mist px-3 py-2 text-sm">
          Total enregistré : <strong>{fcfa(total)}</strong>
          <span className="block text-xs text-muted-foreground">Pour un forfait, laissez « Nombre » à 1 et saisissez le montant total.</span>
        </p>
      )}
      <TextField name="label" label="Précision (facultatif)" placeholder="Ex. 12 places Dakar → Saint-Louis" />
      <SubmitButton className="w-full">Ajouter la recette</SubmitButton>
    </ActionForm>
  );
}

export function MissionExpenseForm({ missionId }: { missionId: string }) {
  const [noReceipt, setNoReceipt] = useState(false);
  const [method, setMethod] = useState("especes");
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ActionForm action={addMissionExpense} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="missionId" value={missionId} />
      <div className="grid grid-cols-2 gap-3">
        <SelectField name="category" label="Dépense" options={EXPENSE_OPTIONS} defaultValue="carburant" className="col-span-2" />
        <TextField name="amount" type="number" inputMode="numeric" min={1} label="Montant (FCFA)" required />
        <SelectField name="method" label="Payé en" options={PAYMENT_METHODS} defaultValue="especes" onChange={(e) => setMethod(e.currentTarget.value)} />
        <TextField name="paidBy" label="Payé par" placeholder="Vous par défaut" />
        <TextField name="spentAt" type="date" label="Date" defaultValue={today} max={today} />
      </div>
      <TextField name="label" label="Description" placeholder="Ex. frais supplémentaire pour bagages" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="noReceipt" checked={noReceipt} onChange={(e) => setNoReceipt(e.currentTarget.checked)} className="size-4 accent-[var(--color-gold)]" />
        Pas de reçu pour cette dépense
      </label>
      {noReceipt ? (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="text-xs text-amber-900">La dépense sera tracée « sans justificatif » : comptée dans le bilan du trajet, et signalée à régulariser en comptabilité.</p>
          <TextAreaField name="noReceiptReason" label="Pourquoi pas de reçu ?" rows={2} required placeholder="Ex. le coxeur ne délivre pas de reçu" />
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-gold/30 bg-gold/5 p-3">
          <FileInput name="proof" label={method === "especes" ? "Photo du reçu (obligatoire en espèces)" : "Photo du reçu ou capture"} hint="Photo, scan ou PDF, 3,5 Mo maximum." />
          {method !== "especes" && (
            <>
              <TextField name="paymentReference" label="Référence de la transaction" placeholder="Ex. ID Wave" />
              <TextField name="proofUrl" type="url" label="Lien de la transaction (facultatif)" placeholder="https://…" />
            </>
          )}
        </div>
      )}
      <SubmitButton className="w-full">Enregistrer la dépense</SubmitButton>
    </ActionForm>
  );
}

export function CloseMissionForm({ missionId, mileageStart, mileageEnd, needsMileage }: { missionId: string; mileageStart: number | null; mileageEnd: number | null; needsMileage: boolean }) {
  return (
    <ActionForm action={closeMission} className="space-y-3">
      <input type="hidden" name="missionId" value={missionId} />
      <div className="grid grid-cols-2 gap-3">
        <TextField name="mileageStart" type="number" inputMode="numeric" label="Km au départ" defaultValue={mileageStart ?? undefined} required={needsMileage} />
        <TextField name="mileageEnd" type="number" inputMode="numeric" label="Km à l'arrivée" defaultValue={mileageEnd ?? undefined} required={needsMileage} />
      </div>
      <TextAreaField name="incidents" label="Incidents (panne, contrôle, accident…)" rows={2} placeholder="Laisser vide s'il n'y en a pas" />
      <TextAreaField name="closingReport" label="Rapport de fin de mission" rows={3} />
      <SubmitButton className="w-full" pendingLabel="Clôture…">Clôturer et figer le bilan</SubmitButton>
    </ActionForm>
  );
}
