import { ActionForm, SubmitButton, TextAreaField } from "@/components/forms";
import { Card } from "@/components/app/ui";
import type { ActionState } from "@/lib/action-state";
import type { DocRevision } from "@/server/db/schema";
import { fcfa, fdatetime } from "@/lib/format";

/** Totaux d'un devis ou d'une facture, remise comprise. */
export function DocTotals({ d, children }: { d: { subtotal: number; discountAmount: number; discountPct: number | null; discountLabel: string | null; taxRate: number; taxAmount: number; total: number }; children?: React.ReactNode }) {
  return (
    <div className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
      {d.discountAmount > 0 && (
        <>
          <p className="flex justify-between">
            <span>Total brut HT</span>
            <span>{fcfa(d.subtotal + d.discountAmount)}</span>
          </p>
          <p className="flex justify-between text-emerald-700">
            <span>
              {d.discountLabel || "Remise"}
              {d.discountPct ? ` (${String(d.discountPct).replace(".", ",")} %)` : ""}
            </span>
            <span>− {fcfa(d.discountAmount)}</span>
          </p>
        </>
      )}
      <p className="flex justify-between">
        <span>{d.discountAmount > 0 ? "Total HT après remise" : "Total HT"}</span>
        <span>{fcfa(d.subtotal)}</span>
      </p>
      <p className="flex justify-between">
        <span>TVA {d.taxRate} %</span>
        <span>{fcfa(d.taxAmount)}</span>
      </p>
      <p className="flex justify-between border-t border-border pt-1 text-base font-semibold">
        <span>Total TTC</span>
        <span>{fcfa(d.total)}</span>
      </p>
      {children}
    </div>
  );
}

export function DocNotesForm({ action, id, notes, title, hint }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; id: string; notes: string | null; title: string; hint: string }) {
  return (
    <Card title={title}>
      <ActionForm action={action} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        <TextAreaField name="notes" label="Texte imprimé sur le document" rows={5} defaultValue={notes ?? ""} hint={hint} />
        <div className="flex justify-end">
          <SubmitButton pendingLabel="Enregistrement…" size="sm">
            Enregistrer
          </SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}

export function RevisionsCard({ revisions }: { revisions: DocRevision[] }) {
  if (!revisions.length) return null;
  return (
    <Card title="Historique des modifications">
      <ol className="space-y-3 text-sm">
        {[...revisions].reverse().map((r, i) => (
          <li key={i} className="border-l-2 border-gold/60 pl-3">
            <p className="font-medium">
              {fdatetime(r.at)}
              {r.byName ? ` · ${r.byName}` : ""}
            </p>
            {r.reason && <p className="text-muted-foreground">{r.reason}</p>}
            <p className="text-xs text-muted-foreground">
              Version précédente : {fcfa(r.previous.total)} TTC
              {r.previous.discountAmount ? `, remise ${fcfa(r.previous.discountAmount)}` : ""} · {r.previous.items.length} ligne{r.previous.items.length > 1 ? "s" : ""}
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
