"use client";

import { useState } from "react";
import { FileInput } from "@/components/file-input";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ProofFields } from "@/components/app/proof-fields";
import { savePartnerPayment } from "@/server/actions/partner-payments";
import { OWNER_PAYOUT_CATEGORIES, PAYMENT_METHODS } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { payoutBreakdown } from "@/lib/payouts";
import type { PayoutRates } from "@/lib/site-content";

type Opt = { value: string; label: string };
export type EditablePayment = {
  id: string;
  category: string | null;
  amount: number;
  baseAmount: number | null;
  taxAmount: number;
  withholdingAmount: number;
  paidAt: string;
  method: string;
  reference: string | null;
  notes: string | null;
  contractId: string | null;
};

const pct = (part: number, base: number) => (base ? Math.round((part / base) * 100) : 0);

/**
 * Paiement versé à un propriétaire partenaire : le montant saisi est le montant convenu, la TVA et la retenue
 * proposées viennent des paramètres ou de la fiche du partenaire, et l'aperçu donne le montant réellement versé.
 */
export function PartnerPaymentForm({
  ownerId,
  owners,
  contracts,
  rates,
  payment,
  today,
}: {
  ownerId?: string;
  owners?: Opt[];
  contracts: Opt[];
  /** Taux par nature de paiement, ceux du partenaire inclus. */
  rates: Record<string, PayoutRates>;
  payment?: EditablePayment;
  today: string;
}) {
  const p = payment;
  const base0 = p ? (p.baseAmount ?? p.amount) : 0;
  const [category, setCategory] = useState(p?.category ?? "reversement");
  const [amount, setAmount] = useState(p ? String(base0) : "");
  const initialRates = p ? { vatRate: pct(p.taxAmount, base0), withholdingPct: pct(p.withholdingAmount, base0) } : (rates[category] ?? { vatRate: 0, withholdingPct: 0 });
  const [vat, setVat] = useState(String(initialRates.vatRate));
  const [wh, setWh] = useState(String(initialRates.withholdingPct));
  const caution = category === "caution";
  const b = payoutBreakdown(Number(amount) || 0, caution ? { vatRate: 0, withholdingPct: 0 } : { vatRate: Number(vat) || 0, withholdingPct: Number(wh) || 0 });

  return (
    <ActionForm action={savePartnerPayment} className="space-y-4" resetOnSuccess={!p}>
      {p && <input type="hidden" name="id" value={p.id} />}
      {ownerId ? <input type="hidden" name="ownerId" value={ownerId} /> : owners && <SelectField name="ownerId" create="proprietaire" label="Propriétaire partenaire" required options={owners} placeholder="Choisir" />}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="category"
          label="Nature"
          options={OWNER_PAYOUT_CATEGORIES}
          value={category}
          onChange={(e) => {
            const next = e.target.value;
            setCategory(next);
            const r = rates[next] ?? { vatRate: 0, withholdingPct: 0 };
            setVat(String(r.vatRate));
            setWh(String(r.withholdingPct));
          }}
        />
        <TextField name="paidAt" type="date" label="Date du paiement" defaultValue={p?.paidAt ?? today} max={today} />
        <TextField name="amount" type="number" min={1} label="Montant convenu (FCFA)" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        {contracts.length > 0 ? <SelectField name="contractId" label="Contrat concerné" options={contracts} placeholder="Aucun" defaultValue={p?.contractId ?? ""} /> : <div className="hidden sm:block" />}
        {!caution && (
          <>
            <TextField name="vatRate" type="number" min={0} max={100} label="TVA (%)" value={vat} onChange={(e) => setVat(e.target.value)} hint="0 = sans TVA." />
            <TextField name="withholdingPct" type="number" min={0} max={100} label="Retenue (%)" value={wh} onChange={(e) => setWh(e.target.value)} hint="Part déduite et reversée à l'État." />
          </>
        )}
      </div>
      <div className="rounded-xl bg-mist p-3 text-sm">
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Montant convenu</span>
          <span>{fcfa(b.base)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">TVA</span>
          <span>{b.vat ? `+ ${fcfa(b.vat)}` : "Sans TVA"}</span>
        </div>
        {b.withholding > 0 && (
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Retenue</span>
            <span>- {fcfa(b.withholding)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between gap-2 border-t border-border pt-1 font-semibold">
          <span>Montant versé au partenaire</span>
          <span>{fcfa(b.net)}</span>
        </div>
      </div>
      {p ? (
        <div className="space-y-3 rounded-xl border border-border p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField name="method" label="Moyen de paiement" options={PAYMENT_METHODS} defaultValue={p.method} />
            <TextField name="paymentReference" label="Référence de transaction" defaultValue={p.reference ?? ""} />
          </div>
          <FileInput name="proof" label="Remplacer le justificatif (facultatif)" hint="Photo, scan ou PDF, 3,5 Mo maximum." />
        </div>
      ) : (
        <ProofFields />
      )}
      <TextAreaField name="notes" label="Note ou période (visible par le partenaire)" rows={2} defaultValue={p?.notes ?? ""} placeholder="Ex. Forfait de janvier 2027 — Toyota Hilux" />
      <SubmitButton className="w-full">{p ? "Enregistrer les modifications" : "Enregistrer le paiement"}</SubmitButton>
    </ActionForm>
  );
}
