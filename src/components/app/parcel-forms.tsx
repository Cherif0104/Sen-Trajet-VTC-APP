"use client";

import { useState } from "react";
import { FileInput } from "@/components/file-input";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { createParcel, updateParcelStatus } from "@/server/actions/parcels";
import { PARCEL_PAYMENT_STATUSES, PARCEL_STATUSES, PAYMENT_METHODS } from "@/lib/domain";
import { SENEGAL_TOWNS } from "@/lib/senegal-towns";

const IMAGE = "image/jpeg,image/png,image/webp";

export function ParcelForm({ missionId, pickup, destination }: { missionId: string; pickup?: string | null; destination?: string | null }) {
  const [pay, setPay] = useState("paye");
  const [method, setMethod] = useState("especes");
  const [withIntermediary, setWithIntermediary] = useState(false);
  return (
    <ActionForm action={createParcel} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="missionId" value={missionId} />
      <FileInput name="photo" label="Photo du colis" accept={IMAGE} hint="Prenez le colis en photo : elle sert d'étiquette." />
      <div className="grid grid-cols-2 gap-3">
        <TextField name="recipientPhone" type="tel" inputMode="tel" label="Tél. destinataire" required />
        <TextField name="recipientName" label="Nom destinataire" />
        <TextField name="senderPhone" type="tel" inputMode="tel" label="Tél. expéditeur" required />
        <TextField name="senderName" label="Nom expéditeur" />
        <TextField name="pickupPoint" label="Pris en charge à" defaultValue={pickup ?? undefined} />
        <TextField name="destinationCity" label="À remettre à (ville)" list="parcel-towns" required defaultValue={destination ?? undefined} />
        <TextField name="destinationDetail" label="Lieu précis" placeholder="Ex. gare routière, marché" className="col-span-2" />
        <TextField name="price" type="number" inputMode="numeric" min={0} label="Prix (FCFA)" required />
        <TextField name="pieces" type="number" inputMode="numeric" min={1} label="Nombre de pièces" defaultValue={1} />
        <SelectField name="paymentStatus" label="Paiement" options={PARCEL_PAYMENT_STATUSES} defaultValue="paye" onChange={(e) => setPay(e.currentTarget.value)} className="col-span-2" />
        {pay === "paye" && (
          <>
            <SelectField name="paymentMethod" label="Payé en" options={PAYMENT_METHODS} defaultValue="especes" onChange={(e) => setMethod(e.currentTarget.value)} />
            {method !== "especes" ? <TextField name="paymentReference" label="Référence" required /> : <span />}
          </>
        )}
      </div>
      <datalist id="parcel-towns">
        {SENEGAL_TOWNS.map((t) => (
          <option key={t.name} value={t.name} />
        ))}
      </datalist>
      <TextField name="description" label="Contenu (facultatif)" placeholder="Ex. sac de riz, carton" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={withIntermediary} onChange={(e) => setWithIntermediary(e.currentTarget.checked)} className="size-4 accent-[var(--color-gold)]" />
        Apporté par un intermédiaire (commission)
      </label>
      {withIntermediary && (
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-mist p-3">
          <TextField name="intermediaryName" label="Nom" />
          <TextField name="intermediaryPhone" type="tel" inputMode="tel" label="Téléphone" />
          <TextField name="intermediaryCommission" type="number" inputMode="numeric" min={0} label="Commission versée (FCFA)" required className="col-span-2" />
        </div>
      )}
      <SubmitButton className="w-full">Enregistrer le colis</SubmitButton>
    </ActionForm>
  );
}

export function ParcelStatusForm({ parcelId, payAtDestination, price }: { parcelId: string; payAtDestination: boolean; price: number }) {
  const [status, setStatus] = useState("livre");
  const [method, setMethod] = useState("especes");
  return (
    <ActionForm action={updateParcelStatus} className="mt-2 space-y-2 rounded-lg border border-border bg-white p-3">
      <input type="hidden" name="parcelId" value={parcelId} />
      <SelectField name="status" label="Nouveau statut" options={PARCEL_STATUSES.filter((s) => s.value !== "enregistre")} defaultValue="livre" onChange={(e) => setStatus(e.currentTarget.value)} />
      {status === "livre" && (
        <>
          <TextField name="deliveredTo" label="Remis à (nom)" />
          <FileInput name="proof" label="Photo de la remise (facultatif)" accept={IMAGE} />
          {payAtDestination && price > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <SelectField name="paymentMethod" label={`Encaissé (${price} FCFA)`} options={PAYMENT_METHODS} defaultValue="especes" onChange={(e) => setMethod(e.currentTarget.value)} />
              {method !== "especes" && <TextField name="paymentReference" label="Référence" required />}
            </div>
          )}
        </>
      )}
      <TextAreaField name="note" label={status === "incident" ? "Décrire l'incident" : "Note (facultatif)"} rows={2} required={status === "incident"} />
      <SubmitButton size="sm" className="w-full">
        Enregistrer
      </SubmitButton>
    </ActionForm>
  );
}
