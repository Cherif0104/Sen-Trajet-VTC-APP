"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { Card } from "@/components/app/ui";
import { deleteQuoteDeposit, recordQuoteDeposit, saveQuoteDeposit } from "@/server/actions/deposits";
import { FileInput } from "@/components/file-input";
import { FileLink } from "@/components/app/file-actions";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";

const today = () => new Date().toISOString().slice(0, 10);
const KINDS = [
  { value: "aucun", label: "Aucun acompte" },
  { value: "pct", label: "En pourcentage du total" },
  { value: "montant", label: "Montant fixe" },
];

type Deposit = { id: string; amount: number; paidAt: string; method: string; reference: string | null; invoiceId: string | null; proofFileId?: string | null };

/** Acompte demandé (condition du devis) et acomptes déjà versés par le client. */
export function QuoteDeposit({
  quoteId,
  total,
  pct,
  amount,
  deposits,
  canRecord,
  invoiceNumber,
}: {
  quoteId: string;
  total: number;
  pct: number | null;
  amount: number;
  deposits: Deposit[];
  canRecord: boolean;
  invoiceNumber: string | null;
}) {
  const [kind, setKind] = useState(pct ? "pct" : amount ? "montant" : "aucun");
  const [value, setValue] = useState(pct ? String(pct).replace(".", ",") : amount ? String(amount) : "");
  const preview = kind === "pct" ? Math.round((total * (Number(value.replace(",", ".")) || 0)) / 100) : kind === "montant" ? Number(value.replace(/\D/g, "")) || 0 : 0;
  const received = deposits.reduce((s, d) => s + d.amount, 0);
  const pending = deposits.filter((d) => !d.invoiceId);

  return (
    <Card title="Acompte">
      <ActionForm action={saveQuoteDeposit} className="space-y-3">
        <input type="hidden" name="id" value={quoteId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField name="depositKind" label="Acompte demandé à la commande" options={KINDS} defaultValue={kind} onChange={(e) => setKind(e.target.value)} />
          {kind !== "aucun" && (
            <TextField
              name="depositValue"
              label={kind === "pct" ? "Pourcentage (%)" : "Montant TTC (FCFA)"}
              inputMode={kind === "pct" ? "decimal" : "numeric"}
              defaultValue={value}
              onChange={(e) => setValue(e.target.value)}
              hint={preview ? `Soit ${fcfa(preview)} à la commande, puis ${fcfa(Math.max(total - preview, 0))} de solde.` : undefined}
            />
          )}
        </div>
        <SubmitButton variant="outline" pendingLabel="Enregistrement…">
          Enregistrer l&apos;acompte demandé
        </SubmitButton>
      </ActionForm>

      <div className="mt-5 border-t border-border pt-4">
        <p className="text-sm font-semibold">Acomptes reçus</p>
        {deposits.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">Aucun versement enregistré pour ce devis.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {deposits.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {fdate(d.paidAt)} · {paymentMethodLabel(d.method)}
                  {d.reference ? ` · ${d.reference}` : ""}
                  {d.invoiceId && <span className="text-xs text-muted-foreground"> · reporté sur la facture</span>}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-medium">{fcfa(d.amount)}</span>
                  {d.proofFileId && (
                    <FileLink src={`/api/files/${d.proofFileId}`} title="Justificatif" className="text-xs text-gold hover:underline">
                      Preuve
                    </FileLink>
                  )}
                  <a href={`/api/recu/${d.id}`} target="_blank" rel="noreferrer" className="text-xs text-gold hover:underline">
                    Reçu
                  </a>
                  {canRecord && !d.invoiceId && (
                    <ConfirmActionButton action={deleteQuoteDeposit} fields={{ id: d.id }} confirm={`Supprimer l'acompte de ${fcfa(d.amount)} du ${fdate(d.paidAt)} ?`} variant="ghost" size="sm" className="text-destructive">
                      Supprimer
                    </ConfirmActionButton>
                  )}
                </span>
              </li>
            ))}
            <li className="flex justify-between py-2 font-semibold">
              <span>Reste à payer</span>
              <span>{fcfa(Math.max(total - received, 0))}</span>
            </li>
          </ul>
        )}
        {canRecord &&
          (invoiceNumber ? (
            <p className="mt-2 text-xs text-muted-foreground">
              La facture {invoiceNumber} existe : les acomptes y sont reportés{pending.length ? "" : " et les prochains versements s'enregistrent sur la facture"}.
            </p>
          ) : (
            <details className="mt-3 rounded-xl border border-border p-3 open:pb-4">
              <summary className="cursor-pointer text-sm font-semibold">Enregistrer un acompte reçu</summary>
              <ActionForm action={recordQuoteDeposit} className="mt-3 space-y-3" resetOnSuccess>
                <input type="hidden" name="quoteId" value={quoteId} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField name="amount" type="number" inputMode="numeric" min={1} max={Math.max(total - received, 1)} label="Montant reçu (FCFA)" required defaultValue={amount && !received ? amount : undefined} />
                  <TextField name="paidAt" type="date" label="Date" defaultValue={today()} max={today()} />
                  <SelectField name="method" label="Moyen" options={PAYMENT_METHODS} defaultValue="wave" />
                  <TextField name="reference" label="Référence (facultatif)" />
                </div>
                <FileInput name="proof" label="Justificatif (facultatif)" hint="Capture Wave, reçu signé, avis de virement. Photo ou PDF, 3,5 Mo maximum." />
                <p className="text-xs text-muted-foreground">Il figure sur le PDF du devis, sera déduit automatiquement de la facture, et le client peut télécharger son reçu.</p>
                <SubmitButton className="w-full">Enregistrer l&apos;acompte</SubmitButton>
              </ActionForm>
            </details>
          ))}
      </div>
    </Card>
  );
}
