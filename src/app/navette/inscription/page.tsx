import Link from "next/link";
import { TopBar } from "@/components/navette/chrome";
import { SignupForm } from "@/components/navette/auth-forms";
import { getNavetteSettings } from "@/server/navette/common";
import { isProductionDeployment } from "@/server/db/target";

export const metadata = { title: "Créer mon compte" };

export default async function NavetteSignupPage({ searchParams }: PageProps<"/navette/inscription">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const settings = await getNavetteSettings();
  const closed = isProductionDeployment() && !settings.allowUnverifiedPhoneSignupInProduction;
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="space-y-6">
      <TopBar back={`/navette/connexion${q}`} />
      {closed ? (
        <div className="rounded-3xl bg-white p-6 ring-1 ring-black/5">
          <h1 className="text-xl font-bold">Inscription bientôt ouverte</h1>
          <p className="mt-2 text-sm text-graphite/60">
            L&apos;inscription en ligne ouvrira avec la vérification du numéro par SMS. En attendant, un agent SEN TRAJET peut réserver pour vous.
          </p>
        </div>
      ) : (
        <SignupForm next={next} pinLength={settings.pinLength} />
      )}
      <p className="pt-2 text-center text-sm">
        Déjà inscrit ?{" "}
        <Link href={`/navette/connexion${q}`} className="font-semibold text-gold-deep underline">
          Se connecter
        </Link>
      </p>
    </div>
  );
}
