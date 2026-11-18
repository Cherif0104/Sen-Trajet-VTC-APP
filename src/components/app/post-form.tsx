import { FileInput } from "@/components/file-input";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { savePost } from "@/server/actions/admin-publications";
import { POST_KINDS } from "@/lib/domain";
import type { schema } from "@/server/db";

type Post = typeof schema.posts.$inferSelect;

export function PostForm({ post }: { post?: Post }) {
  const p = post;
  return (
    <ActionForm action={savePost} className="space-y-4" resetOnSuccess={!p}>
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="title" label="Titre" required defaultValue={p?.title} className="sm:col-span-2" />
        <SelectField name="kind" label="Type" options={POST_KINDS} defaultValue={p?.kind ?? "actualite"} />
        <TextField name="expiresAt" type="date" label="Retirer automatiquement le" hint="Pour une offre limitée dans le temps." defaultValue={p?.expiresAt} />
      </div>
      <TextAreaField name="excerpt" label="Résumé (affiché dans les listes et sur Google)" required rows={2} defaultValue={p?.excerpt} />
      <TextAreaField name="body" label="Texte" hint="Séparez les paragraphes par une ligne vide." rows={10} defaultValue={p?.body} />
      <FileInput name="cover" label={p?.coverUrl ? "Remplacer l'image" : "Image de couverture"} accept="image/png,image/webp,image/jpeg" />
      {p?.coverUrl && <CheckboxField name="removeCover" label="Retirer l'image actuelle" />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="ctaLabel" label="Texte du bouton" placeholder="Ex. Réserver" defaultValue={p?.ctaLabel} />
        <TextField name="ctaHref" label="Lien du bouton" placeholder="/reservation ou https://…" defaultValue={p?.ctaHref} />
      </div>
      <fieldset className="space-y-3 rounded-xl border border-border p-4">
        <legend className="px-1 text-sm font-medium">Annonce partenaire</legend>
        <p className="text-xs text-muted-foreground">Uniquement pour le type « Annonce partenaire ». Le nom de l&apos;annonceur est affiché avec la mention « Annonce ».</p>
        <TextField name="sponsor" label="Annonceur" defaultValue={p?.sponsor} />
        <CheckboxField name="sponsorConsent" label="L'annonceur a validé ce contenu et l'utilisation de son nom" defaultChecked={!!p?.sponsor} />
      </fieldset>
      <CheckboxField name="isFeatured" label="Mettre en avant sur la page d'accueil" defaultChecked={p?.isFeatured} />
      <CheckboxField name="isPublished" label="Publier sur le site" defaultChecked={p?.isPublished} />
      <div className="flex justify-end">
        <SubmitButton>{p ? "Enregistrer" : "Créer la publication"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
