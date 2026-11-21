"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Mail, MessageCircle } from "lucide-react";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { invoiceMission, sendInvoice } from "@/server/actions/billing";
import { fcfa } from "@/lib/format";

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
          <MessageCircle className="size-4" /> Partager par WhatsApp
        </a>
      </div>
    </div>
  );
}
