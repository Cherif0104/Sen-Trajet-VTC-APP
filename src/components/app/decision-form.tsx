"use client";

import { ActionForm, SubmitButton, TextAreaField } from "@/components/forms";
import { decideApproval } from "@/server/actions/admin-hr";

export function DecisionForm({ id }: { id: string }) {
  return (
    <ActionForm action={decideApproval} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <TextAreaField name="comment" label="Commentaire" rows={2} hint="Obligatoire en cas de refus." />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="decision" value="approve" size="sm">
          Valider
        </SubmitButton>
        <SubmitButton name="decision" value="reject" size="sm" variant="outline" className="text-destructive">
          Refuser
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
