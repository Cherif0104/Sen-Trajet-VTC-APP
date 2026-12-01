"use client";

import { useState } from "react";
import { SelectField, TextField } from "@/components/forms";
import { VEHICLE_CONDITIONS, VEHICLE_OWNERSHIP } from "@/lib/domain";

type Opt = { value: string; label: string };

/** Origine du véhicule : la liste proposée dépend du mode de détention. */
export function OwnershipFields({ ownership, ownerId, supplierId, condition, conditionNotes, owners, suppliers }: { ownership?: string | null; ownerId?: string | null; supplierId?: string | null; condition?: string | null; conditionNotes?: string | null; owners: Opt[]; suppliers: Opt[] }) {
  const [mode, setMode] = useState(ownership ?? "propre");
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <SelectField name="ownership" label="Origine du véhicule" options={VEHICLE_OWNERSHIP} value={mode} onChange={(e) => setMode(e.target.value)} />
      {mode === "proprietaire_partenaire" && <SelectField name="ownerId" create="proprietaire" label="Propriétaire partenaire" options={owners} placeholder="Choisir dans la liste" defaultValue={ownerId ?? ""} required />}
      {mode === "location_fournisseur" && <SelectField name="supplierId" create="fournisseur" label="Loueur (fournisseur)" options={suppliers} placeholder="Choisir dans la liste" defaultValue={supplierId ?? ""} required />}
      {mode === "propre" && <p className="self-end pb-3 text-xs text-muted-foreground">Véhicule appartenant à SENTRAJET PREMIUM : rattachez-le à son acte d&apos;acquisition (contrat d&apos;achat ou de vente échelonnée).</p>}
      <SelectField name="condition" label="État général" options={VEHICLE_CONDITIONS} placeholder="Non évalué" defaultValue={condition ?? ""} />
      <TextField name="conditionNotes" label="Constat (rayures, pneus, intérieur…)" defaultValue={conditionNotes} className="md:col-span-2" />
    </div>
  );
}
