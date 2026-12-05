"use client";

import { ActionForm, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ProofFields } from "@/components/app/proof-fields";
import { declarePayment } from "@/server/actions/payment-requests";
import { proposeQuoteAmount } from "@/server/actions/negotiation";
import { fcfa } from "@/lib/format";

const today = () => new Date().toISOString().slice(0, 10);

/** Le client déclare son paiement avec la preuve ; l'équipe confirme la réception. */
export function DeclarePaymentForm({ quoteId, invoiceId, amount, rest, waveLink }: { quoteId?: string; invoiceId?: string; amount: number; rest: number; waveLink?: string | null }) {
  return (
    <ActionForm action={declarePayment} className="space-y-3" resetOnSuccess>
      {quoteId && <input type="hidden" name="quoteId" value={quoteId} />}
      {invoiceId && <input type="hidden" name="invoiceId" value={invoiceId} />}
      {waveLink && (
        <a href={waveLink} target="_blank" rel="noreferrer" className="flex items-center justify-center rounded-xl bg-[#1dc8ff] px-4 py-3 text-sm font-semibold text-[#0b1f33] hover:opacity-90">
          Payer {fcfa(amount)} avec Wave
        </a>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="amount" type="number" inputMode="numeric" min={1} max={rest} label="Montant payé (FCFA)" required defaultValue={amount} />
        <TextField name="paidOn" type="date" label="Date du paiement" defaultValue={today()} max={today()} />
      </div>
      <ProofFields fileLabel="Capture Wave, reçu ou avis de virement" />
      <SubmitButton className="w-full">J&apos;ai payé : déclarer mon paiement</SubmitButton>
    </ActionForm>
  );
}

export function CounterProposalForm({ quoteId, total }: { quoteId: string; total: number }) {
  return (
    <ActionForm action={proposeQuoteAmount} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="quoteId" value={quoteId} />
      <TextField name="amount" type="number" inputMode="numeric" min={1} max={total - 1} label="Montant que vous proposez, TTC (FCFA)" required hint={`Montant actuel : ${fcfa(total)} TTC.`} />
      <TextAreaField name="message" label="Votre message (facultatif)" rows={3} placeholder="Ex. Budget prévu pour notre séminaire, départ possible un jour plus tôt…" />
      <SubmitButton variant="outline" className="w-full">
        Envoyer ma proposition
      </SubmitButton>
    </ActionForm>
  );
}
