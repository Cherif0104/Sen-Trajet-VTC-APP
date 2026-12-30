import { Card, PageHeader } from "@/components/app/ui";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getNavetteSettings } from "@/server/navette/common";
import { providerStatuses } from "@/server/navette/payments";
import { saveNavetteSettings } from "@/server/actions/navette";
import { RECONCILIATION_METHODS } from "@/lib/navette";

export const metadata = { title: "Paramètres navette" };

export default async function NavetteSettingsPage() {
  await requirePermission("navette.settings");
  const s = await getNavetteSettings();
  const providers = providerStatuses();
  return (
    <>
      <PageHeader title="Paramètres navette" description="Valeurs par défaut retenues au lancement (voir docs/navette-defauts-retenus.md). Chaque modification est journalisée." />
      <ActionForm action={saveNavetteSettings} className="space-y-6">
        <Card title="Réservation">
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 md:p-5">
            <TextField label="Places bloquées pendant (min)" name="holdMinutes" type="number" defaultValue={s.holdMinutes} hint="Délai pour payer avant libération automatique." />
            <TextField label="Fermeture avant départ (min)" name="bookingCutoffMinutes" type="number" defaultValue={s.bookingCutoffMinutes} />
            <TextField label="Places max par réservation" name="maxSeatsPerBooking" type="number" defaultValue={s.maxSeatsPerBooking} />
            <TextField label="Annulation en ligne jusqu'à (min avant)" name="clientCancelUntilMinutes" type="number" defaultValue={s.clientCancelUntilMinutes} hint="Réservations non payées uniquement." />
            <TextField label="Tarif de référence (FCFA)" name="defaultPrice" type="number" defaultValue={s.defaultPrice} hint="Proposé pour les nouveaux horaires." />
          </div>
        </Card>
        <Card title="Exploitation">
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 md:p-5">
            <TextField label="Durée estimée d'un trajet (min)" name="tripDurationMinutes" type="number" defaultValue={s.tripDurationMinutes} hint="Hypothèse, sert au contrôle des conflits." />
            <TextField label="Battement entre deux départs (min)" name="turnaroundMinutes" type="number" defaultValue={s.turnaroundMinutes} />
            <TextField label="Jours générés par défaut" name="generationDays" type="number" defaultValue={s.generationDays} />
            <TextField label="Heure de référence aller" name="timeAller" type="time" defaultValue={s.referenceTimes.aller} />
            <TextField label="Heure de référence retour" name="timeRetour" type="time" defaultValue={s.referenceTimes.retour} />
          </div>
        </Card>
        <Card title="Paiement">
          <div className="space-y-4 p-4 md:p-5">
            <div>
              <p className="mb-2 text-sm font-medium">Moyens acceptés au rapprochement</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {RECONCILIATION_METHODS.map((m) => (
                  <CheckboxField key={m.value} name={`method_${m.value}`} label={m.label} defaultChecked={s.reconciliationMethods.includes(m.value)} />
                ))}
              </div>
            </div>
            <TextField label="Numéro de paiement affiché au client" name="paymentNumber" defaultValue={s.paymentNumber} hint="Vide : le client est invité à contacter l'assistance." />
            <TextAreaField label="Consignes de paiement" name="paymentInstructions" defaultValue={s.paymentInstructions} />
            <ul className="space-y-1 text-xs text-muted-foreground">
              {providers.map((p) => (
                <li key={p.id}>
                  {p.label} : non connecté — {p.missing.join(" · ")}
                </li>
              ))}
            </ul>
          </div>
        </Card>
        <Card title="Informations voyageurs">
          <div className="grid gap-4 p-4 md:p-5">
            <TextAreaField label="Annulation, remboursement, absence" name="cancellationPolicy" defaultValue={s.cancellationPolicy} />
            <TextAreaField label="Bagages et colis" name="luggagePolicy" defaultValue={s.luggagePolicy} />
            <TextField label="Téléphone de l'assistance" name="supportPhone" defaultValue={s.supportPhone} />
          </div>
        </Card>
        <Card title="Inscription et code PIN">
          <div className="space-y-4 p-4 md:p-5">
            <SelectField
              label="Longueur du code PIN"
              name="pinLength"
              defaultValue={String(s.pinLength)}
              options={[
                { value: "4", label: "4 chiffres (cahier des charges)" },
                { value: "6", label: "6 chiffres" },
              ]}
              hint="S'applique aux codes créés ou changés ensuite. Les codes existants restent valables."
            />
            <CheckboxField
              name="allowUnverifiedPhoneSignupInProduction"
              defaultChecked={s.allowUnverifiedPhoneSignupInProduction}
              label="Autoriser en production l'inscription sans vérification SMS"
              hint="Déconseillé : aucun fournisseur SMS n'est branché, le numéro ne serait pas prouvé. Hors production, l'inscription reste ouverte pour les tests."
            />
          </div>
        </Card>
        <SubmitButton>Enregistrer les paramètres</SubmitButton>
      </ActionForm>
    </>
  );
}
