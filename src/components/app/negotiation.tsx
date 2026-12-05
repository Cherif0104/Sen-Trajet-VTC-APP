import { ActionForm, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { acceptClientProposal, counterPropose, recordClientProposal } from "@/server/actions/negotiation";
import { setQuoteStatus } from "@/server/actions/admin-commercial";
import type { NegotiationStep } from "@/server/db/schema";
import { fcfa, fdatetime } from "@/lib/format";

/** Fil de la négociation : propositions du client et contre-propositions de l'agence, montants TTC. */
export function NegotiationThread({ steps, clientLabel = "Client" }: { steps: NegotiationStep[]; clientLabel?: string }) {
  if (!steps.length) return null;
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={i} className={`rounded-xl px-3 py-2 text-sm ${s.side === "client" ? "mr-8 bg-mist" : "ml-8 bg-gold/10"}`}>
          <p className="flex flex-wrap justify-between gap-2">
            <span className="font-medium">{s.side === "client" ? `${clientLabel} propose` : "SENTRAJET PREMIUM propose"}</span>
            <span className="font-semibold">{fcfa(s.amount)}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {fdatetime(s.at)}
            {s.byName ? ` · ${s.byName}` : ""} · au lieu de {fcfa(s.previousTotal)}
          </p>
          {s.message && <p className="mt-1 text-sm">{s.message}</p>}
        </li>
      ))}
    </ol>
  );
}

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Réponse à une proposition du client, ou saisie d'une proposition reçue hors plateforme. */
export function NegotiationCard({ quote, expired, validityDays }: { quote: { id: string; status: string; total: number; validUntil: string | null; negotiation: NegotiationStep[] }; expired: boolean; validityDays: number }) {
  const last = quote.negotiation.at(-1);
  const pending = quote.status === "negociation" && last?.side === "client";
  return (
    <div className="space-y-4">
      <NegotiationThread steps={quote.negotiation} />
      {pending && last && (
        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm font-semibold">
            Le client propose {fcfa(last.amount)} TTC au lieu de {fcfa(last.previousTotal)} (écart {fcfa(last.previousTotal - last.amount)}).
          </p>
          <ActionForm action={acceptClientProposal}>
            <input type="hidden" name="quoteId" value={quote.id} />
            <SubmitButton className="w-full">Accepter {fcfa(last.amount)}</SubmitButton>
          </ActionForm>
          <details className="rounded-lg bg-white p-3 open:pb-4">
            <summary className="cursor-pointer text-sm font-semibold">Faire une contre-proposition</summary>
            <ActionForm action={counterPropose} className="mt-3 space-y-3">
              <input type="hidden" name="quoteId" value={quote.id} />
              <TextField name="amount" type="number" inputMode="numeric" min={last.amount} max={last.previousTotal} label="Nouveau montant TTC (FCFA)" required hint={`Entre ${fcfa(last.amount)} (client) et ${fcfa(last.previousTotal)} (offre précédente).`} />
              <TextField name="validUntil" type="date" label="Valable jusqu'au" defaultValue={quote.validUntil && quote.validUntil >= inDays(3) ? quote.validUntil : inDays(validityDays)} min={inDays(0)} />
              <TextAreaField name="message" label="Message au client" rows={2} placeholder="Ex. Nous pouvons faire un geste si vous confirmez cette semaine." />
              <p className="text-xs text-muted-foreground">La différence est appliquée en remise négociée : les lignes ne changent pas, la version précédente est gardée dans l&apos;historique et le client répond depuis son espace.</p>
              <SubmitButton className="w-full">Envoyer la contre-proposition</SubmitButton>
            </ActionForm>
          </details>
          <ConfirmActionButton action={setQuoteStatus} fields={{ id: quote.id, status: "refuse" }} confirm="Clore la négociation et marquer le devis comme refusé ?" variant="ghost" className="text-destructive" success="Devis marqué comme refusé.">
            Clore sans accord
          </ConfirmActionButton>
        </div>
      )}
      {quote.status === "envoye" && !expired && (
        <details className="rounded-xl border border-border p-3 open:pb-4">
          <summary className="cursor-pointer text-sm font-semibold">Le client propose un autre prix (téléphone, WhatsApp)</summary>
          <ActionForm action={recordClientProposal} className="mt-3 space-y-3" resetOnSuccess>
            <input type="hidden" name="quoteId" value={quote.id} />
            <TextField name="amount" type="number" inputMode="numeric" min={1} max={quote.total - 1} label="Montant proposé par le client, TTC (FCFA)" required />
            <TextAreaField name="message" label="Ce qu'il a dit (facultatif)" rows={2} />
            <SubmitButton variant="outline" className="w-full">
              Enregistrer sa proposition
            </SubmitButton>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
