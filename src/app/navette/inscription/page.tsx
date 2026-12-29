import Link from "next/link";
import { ActionForm, CheckboxField, SubmitButton, TextField } from "@/components/forms";
import { navetteRegister } from "@/server/actions/navette";
import { getNavetteSettings } from "@/server/navette/common";
import { isProductionDeployment } from "@/server/db/target";

export const metadata = { title: "Créer mon compte" };

export default async function NavetteSignupPage({ searchParams }: PageProps<"/navette/inscription">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const settings = await getNavetteSettings();
  const closed = isProductionDeployment() && !settings.allowUnverifiedPhoneSignupInProduction;
  return (
    <div className="mx-auto max-w-md space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Créer mon compte</h1>
        <p className="mt-1 text-sm text-muted-foreground">Un numéro de téléphone et un PIN à 4 chiffres suffisent. L&apos;e-mail est facultatif.</p>
      </div>
      {closed ? (
        <div className="rounded-2xl bg-white p-5 text-sm ring-1 ring-border">
          <p className="font-semibold">L&apos;inscription en ligne ouvrira avec la vérification du numéro par SMS.</p>
          <p className="mt-1 text-muted-foreground">En attendant, un agent SEN TRAJET peut réserver pour vous.</p>
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            La vérification du numéro par SMS n&apos;est pas encore branchée : aucun code ne vous sera envoyé. Votre compte est créé avec un numéro « non vérifié ».
          </div>
          <ActionForm action={navetteRegister} className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-border">
            <input type="hidden" name="next" value={next} />
            <TextField label="Téléphone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="77 123 45 67" required />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Prénom" name="firstName" autoComplete="given-name" required />
              <TextField label="Nom" name="lastName" autoComplete="family-name" required />
            </div>
            <TextField label="PIN (4 chiffres)" name="password" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="new-password" hint="Évitez 1234, 0000 ou votre année de naissance." required />
            <TextField label="Confirmer le PIN" name="confirm" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="new-password" required />
            <CheckboxField name="consent" label="J'accepte que SEN TRAJET utilise mon numéro pour gérer mes réservations et me contacter au sujet de mes trajets." />
            <SubmitButton className="w-full" pendingLabel="Création…">
              Créer mon compte
            </SubmitButton>
          </ActionForm>
        </>
      )}
      <p className="text-center text-sm">
        Déjà inscrit ?{" "}
        <Link href={`/navette/connexion${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-gold-deep underline">
          Se connecter
        </Link>
      </p>
    </div>
  );
}
