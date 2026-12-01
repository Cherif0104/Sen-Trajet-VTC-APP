"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCan } from "@/components/app/permissions-context";
import { quickCreate } from "@/server/actions/quick-create";
import { QUICK_KINDS, type QuickKind } from "@/lib/quick-create";
import { ACCOUNT_TYPES, SUPPLIER_CATEGORIES } from "@/lib/domain";

type FieldDef = { name: string; label: string; type?: string; required?: boolean; options?: readonly { value: string; label: string }[]; placeholder?: string; inputMode?: "numeric" | "tel" | "email" };

const FIELDS: Record<QuickKind, FieldDef[]> = {
  client: [
    { name: "fullName", label: "Nom et prénom", required: true },
    { name: "phone", label: "Téléphone", type: "tel", inputMode: "tel", placeholder: "77 000 00 00" },
    { name: "email", label: "E-mail", type: "email", inputMode: "email" },
    { name: "type", label: "Type", options: ACCOUNT_TYPES },
    { name: "companyName", label: "Structure (facultatif)" },
  ],
  vehicule: [
    { name: "brand", label: "Marque", required: true, placeholder: "Toyota" },
    { name: "model", label: "Modèle", required: true, placeholder: "Coaster" },
    { name: "seats", label: "Places", inputMode: "numeric" },
    { name: "plate", label: "Immatriculation" },
    {
      name: "ownership",
      label: "Provenance",
      options: [
        { value: "propre", label: "Véhicule de l'entreprise" },
        { value: "location_fournisseur", label: "Loué chez un partenaire" },
        { value: "proprietaire_partenaire", label: "Confié par un propriétaire" },
      ],
    },
  ],
  chauffeur: [
    { name: "fullName", label: "Nom et prénom", required: true },
    { name: "phone", label: "Téléphone", type: "tel", inputMode: "tel" },
  ],
  fournisseur: [
    { name: "name", label: "Nom", required: true },
    { name: "phone", label: "Téléphone", type: "tel", inputMode: "tel" },
    { name: "category", label: "Catégorie", options: SUPPLIER_CATEGORIES },
  ],
  proprietaire: [
    { name: "fullName", label: "Nom et prénom", required: true },
    { name: "phone", label: "Téléphone", type: "tel", inputMode: "tel" },
    { name: "email", label: "E-mail", type: "email", inputMode: "email" },
  ],
};

/**
 * Bouton « + Nouveau … » d'une liste de choix. La fenêtre n'est pas un formulaire imbriqué :
 * ses champs ne partent pas avec le formulaire de la page.
 */
export function QuickCreate({ kind, onCreated }: { kind: QuickKind; onCreated: (o: { value: string; label: string }) => void }) {
  const can = useCan();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const meta = QUICK_KINDS[kind];
  if (!can(meta.permission)) return null;
  const fields = FIELDS[kind];
  const submit = () =>
    start(async () => {
      const missing = fields.find((f) => f.required && !values[f.name]?.trim());
      if (missing) {
        toast.error(`Indiquez : ${missing.label.toLowerCase()}.`);
        return;
      }
      const fd = new FormData();
      for (const [k, v] of Object.entries(values)) fd.set(k, v);
      const r = await quickCreate(kind, fd).catch(() => ({ ok: false as const, message: "Enregistrement impossible." }));
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      onCreated(r.option);
      toast.success(r.existed ? `Déjà enregistré : « ${r.option.label} » est sélectionné.` : `« ${r.option.label} » créé et sélectionné.`);
      setValues({});
      setOpen(false);
    });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs font-medium text-gold hover:underline">
        <Plus className="size-3.5" /> {meta.button}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{meta.title}</DialogTitle>
            <DialogDescription>Enregistré tout de suite et sélectionné dans la liste. Vous compléterez la fiche plus tard.</DialogDescription>
          </DialogHeader>
          <div
            className="grid gap-3 sm:grid-cols-2"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
                e.preventDefault();
                submit();
              }
            }}
          >
            {fields.map((f) => (
              <div key={f.name} className="space-y-1.5">
                <Label htmlFor={`qc-${kind}-${f.name}`}>
                  {f.label}
                  {f.required && <span className="text-destructive"> *</span>}
                </Label>
                {f.options ? (
                  <select id={`qc-${kind}-${f.name}`} value={values[f.name] ?? f.options[0].value} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} className="h-10 w-full rounded-lg border border-input bg-white px-3 text-base md:text-sm">
                    {f.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input id={`qc-${kind}-${f.name}`} type={f.type ?? "text"} inputMode={f.inputMode} placeholder={f.placeholder} value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} className="h-10 bg-white text-base md:text-sm" />
                )}
              </div>
            ))}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Annuler</Button>} />
            <Button type="button" onClick={submit} disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />} Créer et sélectionner
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
