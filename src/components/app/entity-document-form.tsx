"use client";

import { FileInput } from "@/components/file-input";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { uploadEntityDocument } from "@/server/actions/admin-hr";

export function EntityDocumentForm({ entityType, entityId, docTypes }: { entityType: string; entityId: string; docTypes: readonly { value: string; label: string }[] }) {
  return (
    <ActionForm action={uploadEntityDocument} className="space-y-3 border-t border-border pt-4" resetOnSuccess>
      <input type="hidden" name="entityType" value={entityType} />
      <input type="hidden" name="entityId" value={entityId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField name="docType" label="Type" options={docTypes} defaultValue={docTypes[0]?.value} />
        <TextField name="expiresAt" type="date" label="Expire le" hint="Si le document a une validité" />
      </div>
      <TextField name="label" label="Libellé (facultatif)" placeholder="Ex. CNI recto-verso" />
      <FileInput name="file" label="Fichier" required hint="Photo, scan ou PDF, 3,5 Mo maximum." />
      <SubmitButton className="w-full">Ajouter au dossier</SubmitButton>
    </ActionForm>
  );
}
