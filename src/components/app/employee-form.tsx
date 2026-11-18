"use client";

import { FileInput } from "@/components/file-input";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { createEmployee, updateEmployee } from "@/server/actions/admin-hr";
import type { schema } from "@/server/db";
import { EMPLOYEE_POSITIONS, EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, PAYMENT_METHODS } from "@/lib/domain";

type Employee = typeof schema.employees.$inferSelect;
type Opt = { value: string; label: string };

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {hint && <p className="-mt-2 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

export function EmployeeForm({ employee: e, departments, managers }: { employee?: Employee; departments: Opt[]; managers: Opt[] }) {
  const managerOptions = managers.filter((m) => m.value !== e?.id);
  return (
    <ActionForm action={e ? updateEmployee : createEmployee} className="space-y-5">
      {e && <input type="hidden" name="id" value={e.id} />}
      <Section title="Identité">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="fullName" label="Prénom et nom" required defaultValue={e?.fullName} className="sm:col-span-2" />
          <TextField name="phone" label="Téléphone" defaultValue={e?.phone} />
          <TextField name="email" type="email" label="E-mail" defaultValue={e?.email} />
          <TextField name="birthDate" type="date" label="Date de naissance" defaultValue={e?.birthDate} />
          <TextField name="birthPlace" label="Lieu de naissance" defaultValue={e?.birthPlace} />
          <TextField name="nationalId" label="N° de pièce d'identité" defaultValue={e?.nationalId} hint="Donnée confidentielle, visible des RH seulement" />
          <TextField name="city" label="Ville de résidence" defaultValue={e?.city} />
          <TextField name="address" label="Adresse" defaultValue={e?.address} className="sm:col-span-2" />
          <TextField name="emergencyContact" label="Personne à prévenir (nom, téléphone)" defaultValue={e?.emergencyContact} className="sm:col-span-2" />
        </div>
        {!e && <FileInput name="photo" label="Photo de profil" accept="image/jpeg,image/png,image/webp" hint="JPG, PNG ou WebP." />}
      </Section>

      <Section title="Poste, rattachement et rémunération" hint={e ? "Toute modification de cette section part en validation auprès du supérieur hiérarchique (N+1) avant d'être appliquée." : "Le dossier sera soumis à la validation du supérieur hiérarchique (N+1) de la personne qui le crée."}>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="position" label="Poste" options={EMPLOYEE_POSITIONS} defaultValue={e?.position ?? "chauffeur"} />
          <TextField name="jobTitle" label="Intitulé exact du poste" defaultValue={e?.jobTitle} placeholder="Ex. Chauffeur grand tourisme" />
          <SelectField name="departmentId" label="Département" options={departments} placeholder="Aucun" defaultValue={e?.departmentId} />
          <SelectField name="managerId" label="Manager direct (N+1)" options={managerOptions} placeholder="Aucun (rattaché à la direction)" defaultValue={e?.managerId} />
          <SelectField name="employmentType" label="Type de contrat" options={EMPLOYMENT_TYPES} defaultValue={e?.employmentType ?? "cdi"} />
          <SelectField name="status" label="Statut" options={EMPLOYEE_STATUSES} defaultValue={e?.status ?? "actif"} />
          <TextField name="hireDate" type="date" label="Date d'embauche" defaultValue={e?.hireDate} />
          <TextField name="trialEndDate" type="date" label="Fin de période d'essai" defaultValue={e?.trialEndDate} />
          <TextField name="endDate" type="date" label="Date de fin (CDD, stage, sortie)" defaultValue={e?.endDate} />
          <span className="hidden sm:block" />
          <TextField name="baseSalary" type="number" min={0} label="Salaire de base mensuel (FCFA)" defaultValue={e?.baseSalary ?? undefined} />
          <TextField name="allowances" type="number" min={0} label="Indemnités fixes mensuelles (FCFA)" defaultValue={e?.allowances ?? undefined} hint="Transport, logement… selon le contrat" />
        </div>
      </Section>

      <Section title="Paiement du salaire">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="salaryPaymentMethod" label="Moyen de paiement" options={PAYMENT_METHODS} placeholder="Non défini" defaultValue={e?.salaryPaymentMethod} />
          <TextField name="salaryAccount" label="Compte ou numéro de paiement" defaultValue={e?.salaryAccount} placeholder="N° Wave, RIB…" />
        </div>
      </Section>

      <TextAreaField name="notes" label="Notes RH internes" rows={3} defaultValue={e?.notes} />
      <SubmitButton className="w-full sm:w-auto">{e ? "Enregistrer le dossier" : "Créer le dossier"}</SubmitButton>
    </ActionForm>
  );
}
