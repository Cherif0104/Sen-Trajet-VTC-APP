"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextAreaField } from "@/components/forms";
import { requestAgent } from "@/server/actions/agent-requests";

type Option = { value: string; label: string };

/** Confier la validation d'un devis ou l'établissement de sa facture à un agent précis. */
export function AgentRequest({ quoteId, kinds, agents }: { quoteId: string; kinds: Option[]; agents: Record<string, Option[]> }) {
  const [kind, setKind] = useState(kinds[0]?.value ?? "");
  return (
    <ActionForm action={requestAgent} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="quoteId" value={quoteId} />
      <SelectField name="kind" label="Étape à confier" options={kinds} defaultValue={kind} onChange={(e) => setKind(e.target.value)} />
      <SelectField
        key={kind}
        name="assigneeId"
        label="Agent"
        options={agents[kind] ?? []}
        placeholder="Circuit habituel (responsable ou direction)"
        hint="L'agent est notifié et retrouve la demande dans Validations. S'il valide, l'étape se fait toute seule."
      />
      <TextAreaField name="note" label="Message (facultatif)" rows={2} placeholder="Ex. remise de 10 % accordée au client, à confirmer" />
      <SubmitButton variant="outline" className="w-full">
        Envoyer la demande
      </SubmitButton>
    </ActionForm>
  );
}
