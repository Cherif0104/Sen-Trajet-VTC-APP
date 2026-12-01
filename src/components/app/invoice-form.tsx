import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { LineItemsEditor } from "@/components/app/line-items-editor";
import { saveInvoice } from "@/server/actions/admin-finance";
import type { LineItem } from "@/server/db/schema";

export function InvoiceForm({
  invoice,
  customers,
  defaults,
}: {
  invoice?: { id: string; customerId: string | null; items: LineItem[]; taxRate: number; discountPct?: number | null; discountAmount?: number; discountLabel?: string | null; status?: string; dueAt: string | null; notes: string | null };
  customers: { value: string; label: string }[];
  defaults: { customerId?: string | null; items?: LineItem[]; taxRate: number; discount?: { pct: number | null; amount: number; label: string | null } | null; dueAt?: string; notes?: string; quoteId?: string; requestId?: string };
}) {
  const revising = !!invoice?.status && invoice.status !== "brouillon";
  return (
    <ActionForm action={saveInvoice} className="space-y-6">
      {invoice && <input type="hidden" name="id" value={invoice.id} />}
      {defaults.quoteId && <input type="hidden" name="quoteId" value={defaults.quoteId} />}
      {defaults.requestId && <input type="hidden" name="requestId" value={defaults.requestId} />}
      <div className="grid gap-4 md:grid-cols-2">
        <SelectField name="customerId" create="client" label="Client facturé" required options={customers} placeholder="Choisir un client" defaultValue={invoice?.customerId ?? defaults.customerId ?? ""} />
        <TextField name="dueAt" type="date" label="Date d'échéance" defaultValue={invoice?.dueAt ?? defaults.dueAt} />
      </div>
      <LineItemsEditor
        initial={invoice?.items ?? defaults.items ?? []}
        taxRate={invoice?.taxRate ?? defaults.taxRate}
        discount={invoice ? { pct: invoice.discountPct ?? null, amount: invoice.discountAmount ?? 0, label: invoice.discountLabel ?? null } : defaults.discount}
      />
      <TextAreaField name="notes" label="Mentions et conditions de paiement" rows={3} defaultValue={invoice?.notes ?? defaults.notes ?? ""} />
      {revising && <TextField name="reason" label="Motif de la correction" required placeholder="Ex. remise de 10 % accordée par écrit le 01/12" hint="Conservé dans l'historique de la facture avec la version précédente." />}
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Enregistrement…">{revising ? "Enregistrer la facture corrigée" : invoice ? "Enregistrer le brouillon" : "Créer la facture (brouillon)"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
