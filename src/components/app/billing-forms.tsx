"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Mail, MessageCircle, Plus, Trash2 } from "lucide-react";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { invoiceMission, markInvoicePaid, rotateShareLink, saveInvoiceSchedule, sendInvoice } from "@/server/actions/billing";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { recordPayment } from "@/server/actions/admin-finance";
import { PAYMENT_METHODS } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { scheduleStatus, splitSchedule, type Installment } from "@/lib/installments";

const MODES = [
  { value: "ht", label: "Montant hors taxes (TVA ajoutée)" },
  { value: "ttc", label: "Montant TTC (TVA incluse)" },
];
const DUE = [
  { value: "0", label: "À réception" },
  { value: "15", label: "15 jours" },
  { value: "30", label: "30 jours" },
];

export function InvoiceMissionForm({
  missionId,
  suggested,
  collected,
  taxRate,
  hasEmail,
}: {
  missionId: string;
  suggested: number | null;
  collected: number;
  taxRate: number;
  hasEmail: boolean;
}) {
  const initial = suggested || collected || 0;
  const [v, setV] = useState({ amount: initial, mode: "ttc", rate: taxRate });
  const total = v.mode === "ttc" ? v.amount : v.amount + Math.round((v.amount * v.rate) / 100);
  const read = (e: React.FormEvent<HTMLDivElement>) => {
    const form = (e.target as HTMLInputElement).form;
    if (!form) return;
    const fd = new FormData(form);
    setV({ amount: Number(fd.get("amount")) || 0, mode: String(fd.get("amountMode") ?? "ttc"), rate: Number(fd.get("taxRate")) || 0 });
  };
  return (
    <ActionForm action={invoiceMission} className="space-y-3">
      <input type="hidden" name="missionId" value={missionId} />
      <div className="grid gap-3 sm:grid-cols-2" onChange={read}>
        <TextField name="amount" type="number" inputMode="numeric" min={1} label="Montant (FCFA)" defaultValue={initial || undefined} required />
        <SelectField name="amountMode" label="Le montant est" options={MODES} defaultValue="ttc" />
        <TextField name="taxRate" type="number" inputMode="numeric" min={0} max={100} label="TVA (%)" defaultValue={taxRate} />
        <SelectField name="dueDays" label="Échéance" options={DUE} defaultValue="15" />
      </div>
      <TextField name="label" label="Désignation (facultatif)" placeholder="Laissée vide : type, véhicule, trajet, date et référence" />
      <p className="rounded-lg bg-mist px-3 py-2 text-xs text-muted-foreground">
        Total facturé : <strong className="text-foreground">{fcfa(total)}</strong>
        {collected > 0 && (
          <>
            {" "}· déjà encaissé sur la prestation : {fcfa(Math.min(collected, total))} · reste à payer : {fcfa(Math.max(total - collected, 0))}
          </>
        )}
      </p>
      {hasEmail ? (
        <CheckboxField name="send" label="Envoyer la facture au client par e-mail" defaultChecked />
      ) : (
        <p className="text-xs text-muted-foreground">Pas d&apos;e-mail sur la fiche client : vous pourrez partager le lien par WhatsApp depuis la facture.</p>
      )}
      <SubmitButton className="w-full">Générer la facture définitive</SubmitButton>
    </ActionForm>
  );
}

export function InvoiceShare({ id, url, phone, number, emailed }: { id: string; url: string; phone: string | null; number: string; emailed: boolean }) {
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const wa = phone ? phone.replace(/\D/g, "") : "";
  const waIntl = wa.length === 9 ? `221${wa}` : wa.replace(/^00/, "");
  const text = encodeURIComponent(`Bonjour, voici votre facture ${number} SENTRAJET PREMIUM : ${url}`);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input readOnly value={url} className="min-w-0 flex-1 rounded-md border border-border bg-mist px-2 py-1.5 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Lien de téléchargement" />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            toast.success("Lien copié.");
          }}
        >
          {copied ? <Check /> : <Copy />} Copier
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            const fd = new FormData();
            fd.set("id", id);
            const r = await sendInvoice(fd);
            setPending(false);
            if (r.ok) toast.success(r.message ?? "Facture envoyée.");
            else toast.error(r.message ?? "Envoi impossible.");
          }}
        >
          <Mail /> {emailed ? "Renvoyer par e-mail" : "Envoyer par e-mail"}
        </Button>
        <a
          href={`https://wa.me/${waIntl}?text=${text}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:border-gold"
        >
          <MessageCircle className="size-4" /> {wa ? "Partager par WhatsApp" : "WhatsApp (choisir le contact)"}
        </a>
      </div>
      <ConfirmActionButton
        action={rotateShareLink}
        fields={{ id }}
        confirm="Créer un nouveau lien ? L'ancien lien cessera de fonctionner, y compris pour le client."
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
      >
        Désactiver ce lien et en créer un nouveau
      </ConfirmActionButton>
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/** Qualifie le paiement : soldée en un geste, ou acompte / tranche d'un montant libre. */
export function InvoicePayment({ id, total, paid, nextDue }: { id: string; total: number; paid: number; nextDue: number | null }) {
  const [mode, setMode] = useState<"full" | "partial">(nextDue ? "partial" : "full");
  const rest = total - paid;
  const pct = total ? Math.min(100, Math.round((paid / total) * 100)) : 0;
  return (
    <div className="space-y-4">
      <div>
        <div className="flex justify-between text-sm">
          <span>{paid ? `${fcfa(paid)} reçus sur ${fcfa(total)}` : "Aucun paiement reçu"}</span>
          <span className="font-semibold">{pct} %</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Part réglée">
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type de paiement">
        <Button type="button" variant={mode === "full" ? "default" : "outline"} onClick={() => setMode("full")} role="radio" aria-checked={mode === "full"}>
          Payée en totalité
        </Button>
        <Button type="button" variant={mode === "partial" ? "default" : "outline"} onClick={() => setMode("partial")} role="radio" aria-checked={mode === "partial"}>
          Paiement partiel
        </Button>
      </div>
      {mode === "full" ? (
        <ActionForm action={markInvoicePaid} className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <p className="text-sm text-muted-foreground">Enregistre le règlement du reste dû, soit {fcfa(rest)}. La facture passe au statut « Payée ».</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField name="paidAt" type="date" label="Date du paiement" defaultValue={today()} max={today()} />
            <SelectField name="method" label="Moyen" options={PAYMENT_METHODS} defaultValue="virement" />
            <TextField name="reference" label="Référence (facultatif)" className="sm:col-span-2" />
          </div>
          <SubmitButton className="w-full">Marquer comme payée</SubmitButton>
        </ActionForm>
      ) : (
        <ActionForm action={recordPayment} className="space-y-3" resetOnSuccess>
          <input type="hidden" name="invoiceId" value={id} />
          <p className="text-sm text-muted-foreground">Acompte ou tranche d&apos;échéancier. La facture reste « Partiellement payée » jusqu&apos;au solde.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField name="amount" type="number" inputMode="numeric" min={1} max={rest} label="Montant reçu (FCFA)" required defaultValue={nextDue ?? undefined} hint={nextDue ? "Montant de la prochaine tranche." : undefined} />
            <TextField name="paidAt" type="date" label="Date" defaultValue={today()} max={today()} />
            <SelectField name="method" label="Moyen" options={PAYMENT_METHODS} defaultValue="virement" />
            <TextField name="reference" label="Référence (facultatif)" />
          </div>
          <SubmitButton className="w-full">Enregistrer le paiement</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

const STATE = {
  payee: { label: "Payée", cls: "bg-emerald-50 text-emerald-700" },
  partielle: { label: "Entamée", cls: "bg-sky-50 text-sky-700" },
  en_retard: { label: "En retard", cls: "bg-red-50 text-red-700" },
  a_venir: { label: "À venir", cls: "bg-mist text-graphite" },
} as const;

/** Échéancier : liste des tranches avec leur état, et édition (tranches égales ou montants libres). */
export function InvoiceSchedule({ id, total, paid, schedule, editable }: { id: string; total: number; paid: number; schedule: Installment[]; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"split" | "custom">("split");
  const [count, setCount] = useState("3");
  const [first, setFirst] = useState(today());
  const [every, setEvery] = useState("month");
  const [rows, setRows] = useState(() => (schedule.length ? schedule : splitSchedule(total, 2, today())).map((r, i) => ({ key: i, dueDate: r.dueDate, amount: String(r.amount) })));
  const sum = rows.reduce((s, r) => s + (Number(r.amount.replace(/\D/g, "")) || 0), 0);
  const preview = Number(count) >= 2 && first ? splitSchedule(total, Number(count), first, every === "week" ? { days: 7 } : every === "2weeks" ? { days: 14 } : { months: 1 }) : [];
  const states = scheduleStatus(schedule, paid, today());

  return (
    <div className="space-y-4">
      {schedule.length ? (
        <ul className="divide-y divide-border text-sm">
          {states.map((s, i) => (
            <li key={i} className="flex items-center justify-between gap-2 py-2">
              <span>
                <span className="font-medium">Tranche {i + 1}</span> · avant le {fdate(s.dueDate)}
                {s.status === "partielle" || (s.status === "en_retard" && s.covered > 0) ? <span className="block text-xs text-muted-foreground">{fcfa(s.covered)} déjà reçus</span> : null}
              </span>
              <span className="flex items-center gap-2">
                <span className="font-medium">{fcfa(s.amount)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE[s.status].cls}`}>{STATE[s.status].label}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Paiement en une fois. Si le client demande à étaler, définissez les tranches : elles figurent sur le PDF de la facture.</p>
      )}
      {editable && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            {schedule.length ? "Modifier l'échéancier" : "Accorder un échéancier"}
          </Button>
          {schedule.length > 0 && (
            <ActionForm action={saveInvoiceSchedule} toastOnSuccess>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="mode" value="clear" />
              <SubmitButton variant="ghost" size="sm">
                Revenir à un paiement unique
              </SubmitButton>
            </ActionForm>
          )}
        </div>
      )}
      {editable && editing && (
        <ActionForm action={saveInvoiceSchedule} className="space-y-3 rounded-xl border border-border p-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="mode" value={mode} />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" size="sm" variant={mode === "split" ? "default" : "outline"} onClick={() => setMode("split")}>
              Tranches égales
            </Button>
            <Button type="button" size="sm" variant={mode === "custom" ? "default" : "outline"} onClick={() => setMode("custom")}>
              Montants libres
            </Button>
          </div>
          {mode === "split" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <TextField name="count" type="number" inputMode="numeric" min={2} max={36} label="Nombre de tranches" value={count} onChange={(e) => setCount(e.target.value)} />
                <TextField name="firstDate" type="date" label="Première échéance" value={first} onChange={(e) => setFirst(e.target.value)} />
                <SelectField
                  name="every"
                  label="Rythme"
                  options={[
                    { value: "month", label: "Chaque mois" },
                    { value: "2weeks", label: "Toutes les 2 semaines" },
                    { value: "week", label: "Chaque semaine" },
                  ]}
                  value={every}
                  onChange={(e) => setEvery(e.target.value)}
                />
              </div>
              {preview.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {preview.map((p) => `${fdate(p.dueDate)} : ${fcfa(p.amount)}`).join(" · ")}
                </p>
              )}
            </>
          ) : (
            <div className="space-y-2">
              {rows.map((r) => (
                <div key={r.key} className="flex gap-2">
                  <Input type="date" name="due_date" value={r.dueDate} onChange={(e) => setRows((l) => l.map((x) => (x.key === r.key ? { ...x, dueDate: e.target.value } : x)))} className="h-10 bg-white" aria-label="Date d'échéance" />
                  <Input name="due_amount" inputMode="numeric" value={r.amount} onChange={(e) => setRows((l) => l.map((x) => (x.key === r.key ? { ...x, amount: e.target.value } : x)))} className="h-10 w-36 bg-white" aria-label="Montant" />
                  <Button type="button" variant="ghost" size="icon" className="h-10" aria-label="Retirer la tranche" onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setRows((l) => [...l, { key: Date.now(), dueDate: today(), amount: String(Math.max(0, total - sum)) }])}>
                  <Plus className="size-4" /> Ajouter une tranche
                </Button>
                <span className={`text-xs font-medium ${sum === total ? "text-emerald-700" : "text-red-700"}`}>
                  {fcfa(sum)} / {fcfa(total)}
                </span>
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <SubmitButton size="sm">Enregistrer l&apos;échéancier</SubmitButton>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Annuler
            </Button>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
