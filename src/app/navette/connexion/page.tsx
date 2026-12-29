import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { getCurrentUser } from "@/server/auth";
import { navetteLogin } from "@/server/actions/navette";

export const metadata = { title: "Connexion" };

export default async function NavetteLoginPage({ searchParams }: PageProps<"/navette/connexion">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const user = await getCurrentUser();
  if (user?.role === "client") redirect(next.startsWith("/navette") ? next : "/navette/mes-billets");
  return (
    <div className="mx-auto max-w-md space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Connexion</h1>
        <p className="mt-1 text-sm text-muted-foreground">Votre numéro de téléphone et votre PIN à 4 chiffres.</p>
      </div>
      <ActionForm action={navetteLogin} className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-border">
        <input type="hidden" name="next" value={next} />
        <TextField label="Téléphone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="77 123 45 67" required />
        <TextField label="PIN" name="password" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="current-password" required />
        <SubmitButton className="w-full" pendingLabel="Connexion…">
          Se connecter
        </SubmitButton>
      </ActionForm>
      <p className="text-center text-sm">
        Pas encore de compte ?{" "}
        <Link href={`/navette/inscription${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-gold-deep underline">
          Créer mon compte
        </Link>
      </p>
      <p className="text-center text-xs text-muted-foreground">
        PIN oublié ? Contactez l&apos;assistance SEN TRAJET : la réinitialisation se fera par SMS dès que la vérification du numéro sera disponible.
      </p>
      <p className="text-center text-xs text-muted-foreground">
        Équipe SEN TRAJET ?{" "}
        <Link href="/connexion?next=/gestion-navette" className="underline">
          Connexion e-mail
        </Link>
      </p>
    </div>
  );
}
