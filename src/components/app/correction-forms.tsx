"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { updateExpense, updatePayment, updateRevenue } from "@/server/actions/corrections";
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES, PAYMENT_METHODS } from "@/lib/domain";

export function RevenueEditForm({ r }: { r: { id: string; label: string | null; quantity: number; unitPrice: number; paymentMethod: string; date: string } }) {
  return (
    <ActionForm action={updateRevenue} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={r.id} />
      <TextField name="label" label="Libellé" defaultValue={r.label ?? ""} className="sm:col-span-2" />
      <TextField name="quantity" type="number" inputMode="numeric" min={1} label="Nombre" defaultValue={r.quantity} required />
      <TextField name="unitPrice" type="number" inputMode="numeric" min={1} label="Prix unitaire (FCFA)" defaultValue={r.unitPrice} required />
      <SelectField name="method" label="Moyen" options={PAYMENT_METHODS} defaultValue={r.paymentMethod} />
      <TextField name="date" type="date" label="Date" defaultValue={r.date} />
      <SubmitButton className="sm:col-span-2">Enregistrer la correction</SubmitButton>
    </ActionForm>
  );
}

export function ExpenseEditForm({
  e,
}: {
  e: { id: string; label: string; category: string; amountHt: number; taxAmount: number; spentAt: string; paymentMethod: string | null; status: string };
}) {
  return (
    <ActionForm action={updateExpense} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={e.id} />
      <TextField name="label" label="Libellé" defaultValue={e.label} required className="sm:col-span-2" />
      <SelectField name="category" label="Catégorie" options={EXPENSE_CATEGORIES} defaultValue={e.category} />
      <SelectField name="status" label="Statut" options={EXPENSE_STATUSES} defaultValue={e.status} />
      <TextField name="amountHt" type="number" inputMode="numeric" min={1} label="Montant HT (FCFA)" defaultValue={e.amountHt} required />
      <TextField name="taxAmount" type="number" inputMode="numeric" min={0} label="TVA (FCFA)" defaultValue={e.taxAmount} />
      <SelectField name="method" label="Moyen" options={PAYMENT_METHODS} defaultValue={e.paymentMethod ?? "especes"} />
      <TextField name="spentAt" type="date" label="Date" defaultValue={e.spentAt} required />
      <SubmitButton className="sm:col-span-2">Enregistrer la correction</SubmitButton>
    </ActionForm>
  );
}

export function PaymentEditForm({ p }: { p: { id: string; amount: number; method: string; paidAt: string } }) {
  return (
    <ActionForm action={updatePayment} className="grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="id" value={p.id} />
      <TextField name="amount" type="number" inputMode="numeric" min={1} label="Montant (FCFA)" defaultValue={p.amount} required />
      <SelectField name="method" label="Moyen" options={PAYMENT_METHODS} defaultValue={p.method} />
      <TextField name="paidAt" type="date" label="Date" defaultValue={p.paidAt} required />
      <SubmitButton className="sm:col-span-3">Enregistrer la correction</SubmitButton>
    </ActionForm>
  );
}
