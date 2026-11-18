"use client";

import { FileInput } from "@/components/file-input";
import { SelectField, TextField } from "@/components/forms";
import { PAYMENT_METHODS } from "@/lib/domain";

/** Moyen de paiement + preuve (pièce jointe, référence ou lien de la transaction). */
export function ProofFields({ methodName = "method", defaultMethod = "wave", fileLabel = "Justificatif (facture, reçu, capture)" }: { methodName?: string; defaultMethod?: string; fileLabel?: string }) {
  return (
    <div className="space-y-3 rounded-xl border border-gold/30 bg-gold/5 p-3">
      <p className="text-xs font-medium text-ink">Preuve obligatoire : une pièce jointe, ou la référence ou le lien de la transaction. Les espèces exigent un reçu.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField name={methodName} label="Moyen de paiement" options={PAYMENT_METHODS} defaultValue={defaultMethod} />
        <TextField name="paymentReference" label="Référence de transaction" placeholder="Ex. ID Wave, n° de chèque" />
      </div>
      <TextField name="proofUrl" label="Lien de la transaction (facultatif)" type="url" placeholder="https://…" />
      <FileInput name="proof" label={fileLabel} hint="Photo, scan ou PDF, 3,5 Mo maximum." />
    </div>
  );
}
