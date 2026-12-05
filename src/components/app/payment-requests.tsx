import { FileText } from "lucide-react";
import { ActionForm, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { FileLink } from "@/components/app/file-actions";
import { Card, StatusBadge } from "@/components/app/ui";
import { cancelPaymentRequest, confirmPaymentRequest, rejectPaymentRequest, requestPayment } from "@/server/actions/payment-requests";
import type { Due } from "@/server/payments";
import type { PaymentRequestRow } from "@/server/queries/payments";
import { PAYMENT_REQUEST_STATUSES, paymentMethodLabel, paymentRequestKindLabel } from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Suivi des paiements d'un dossier : ce qui est dû maintenant, demande au client, déclarations du
 * client à vérifier. Confirmer une déclaration crée l'encaissement et rend le reçu disponible.
 */
export function PaymentRequestsCard({ due, rows, docRef, canRequest, canConfirm }: { due: Due | null; rows: PaymentRequestRow[]; docRef: { quoteId?: string; invoiceId?: string }; canRequest: boolean; canConfirm: boolean }) {
  const open = rows.find(({ r }) => r.status === "demandee" || r.status === "declaree");
  return (
    <Card title="Demandes de paiement">
      {due ? (
        <div className="mb-4 rounded-xl bg-gold/10 p-3 text-sm">
          <p className="font-semibold">
            À régler maintenant : {paymentRequestKindLabel(due.kind).toLowerCase()} de {fcfa(due.amount)}
          </p>
          <p className="text-muted-foreground">
            {due.doc === "facture" ? "Facture" : "Devis"} {due.number} · {fcfa(due.paid)} déjà réglés sur {fcfa(due.total)}, reste {fcfa(due.rest)}.
          </p>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted-foreground">Rien à demander pour le moment : le dossier est soldé, ou le devis n&apos;est pas encore accepté et aucun acompte n&apos;est prévu.</p>
      )}
      {due && canRequest && open?.r.status !== "declaree" && (
        <details className="mb-4 rounded-xl border border-border p-3 open:pb-4" open={!open}>
          <summary className="cursor-pointer text-sm font-semibold">{open ? "Renouveler la demande" : "Demander le paiement au client"}</summary>
          <ActionForm action={requestPayment} className="mt-3 space-y-3" resetOnSuccess>
            {docRef.quoteId && <input type="hidden" name="quoteId" value={docRef.quoteId} />}
            {docRef.invoiceId && <input type="hidden" name="invoiceId" value={docRef.invoiceId} />}
            <TextField name="amount" type="number" inputMode="numeric" min={1} max={due.rest} label="Montant demandé (FCFA)" defaultValue={due.amount} hint={`Proposé : ${paymentRequestKindLabel(due.kind).toLowerCase()}. Au plus ${fcfa(due.rest)}.`} />
            <TextAreaField name="message" label="Message au client (facultatif)" rows={2} placeholder="Ex. Merci de régler avant le départ du 12." />
            <p className="text-xs text-muted-foreground">Le client est prévenu dans son espace et par e-mail, avec le lien Wave. Il déclare ensuite son paiement avec la preuve ; vous confirmez la réception ici.</p>
            <SubmitButton className="w-full">Envoyer la demande</SubmitButton>
          </ActionForm>
        </details>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune demande ni déclaration pour ce dossier.</p>
      ) : (
        <ul className="-my-2 divide-y divide-border text-sm">
          {rows.map(({ r, requestedByName, decidedByName }) => (
            <li key={r.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {paymentRequestKindLabel(r.kind)} · {fcfa(r.declaredAmount ?? r.amount)}
                </span>
                <StatusBadge list={PAYMENT_REQUEST_STATUSES} value={r.status} />
              </div>
              <p className="text-xs text-muted-foreground">
                {r.requestedBy ? `Demandé le ${fdatetime(r.createdAt)}${requestedByName ? ` par ${requestedByName}` : ""}` : `Déclaré spontanément par le client`}
                {r.declaredAt && ` · déclaré payé le ${fdatetime(r.declaredAt)}`}
                {r.decidedAt && r.status !== "declaree" && ` · ${r.status === "confirmee" ? "confirmé" : r.status === "rejetee" ? "rejeté" : "clos"} le ${fdatetime(r.decidedAt)}${decidedByName ? ` par ${decidedByName}` : ""}`}
              </p>
              {r.message && <p className="rounded-lg bg-mist px-3 py-2 text-xs">{r.message}</p>}
              {r.declaredAt && (
                <div className="rounded-lg border border-border p-3 text-xs">
                  <p>
                    Payé le {fdate(r.paidOn)} par {paymentMethodLabel(r.method ?? "")}
                    {r.transactionRef ? ` · réf. ${r.transactionRef}` : ""}
                  </p>
                  {r.proofFileId && (
                    <FileLink src={`/api/files/${r.proofFileId}`} title="Justificatif du client" className="mt-1 inline-flex items-center gap-1.5 text-gold hover:underline">
                      <FileText className="size-3.5" /> Voir le justificatif
                    </FileLink>
                  )}
                </div>
              )}
              {r.decisionNote && <p className="text-xs">Motif : {r.decisionNote}</p>}
              {r.status === "declaree" && canConfirm && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <ActionForm action={confirmPaymentRequest} className="space-y-2 rounded-lg bg-emerald-50 p-3">
                    <input type="hidden" name="id" value={r.id} />
                    <TextField name="amount" type="number" inputMode="numeric" label="Montant reçu" defaultValue={r.declaredAmount ?? r.amount} />
                    <TextField name="paidAt" type="date" label="Date de réception" defaultValue={r.paidOn ?? today()} max={today()} />
                    <SubmitButton className="w-full">Confirmer la réception</SubmitButton>
                  </ActionForm>
                  <ActionForm action={rejectPaymentRequest} className="space-y-2 rounded-lg bg-red-50 p-3">
                    <input type="hidden" name="id" value={r.id} />
                    <TextAreaField name="note" label="Motif (visible par le client)" rows={3} required placeholder="Ex. Aucun versement Wave reçu à cette référence." />
                    <SubmitButton variant="outline" className="w-full">
                      Paiement non reçu
                    </SubmitButton>
                  </ActionForm>
                </div>
              )}
              {r.status === "declaree" && !canConfirm && <p className="text-xs text-amber-700">À confirmer par l&apos;équipe financière après vérification de la réception.</p>}
              {r.status === "demandee" && canRequest && (
                <ConfirmActionButton action={cancelPaymentRequest} fields={{ id: r.id }} confirm="Retirer cette demande de paiement ? Le client ne la verra plus comme en attente." variant="ghost" size="sm">
                  Retirer la demande
                </ConfirmActionButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
