"use client";

import { FileInput } from "@/components/file-input";
import { ActionForm, SubmitButton } from "@/components/forms";
import { uploadPhoto } from "@/server/actions/admin-hr";

export function PhotoUploadForm({ target, id }: { target: "employee" | "customer" | "owner"; id: string }) {
  return (
    <ActionForm action={uploadPhoto} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="id" value={id} />
      <FileInput name="photo" label="Photo de profil" accept="image/jpeg,image/png,image/webp" hint="JPG, PNG ou WebP." required />
      <SubmitButton size="sm" variant="outline" className="w-full">
        Mettre à jour la photo
      </SubmitButton>
    </ActionForm>
  );
}
