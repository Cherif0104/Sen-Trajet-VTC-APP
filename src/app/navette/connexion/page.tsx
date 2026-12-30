import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/navette/chrome";
import { LoginForm } from "@/components/navette/auth-forms";
import { getCurrentUser } from "@/server/auth";
import { getNavetteSettings } from "@/server/navette/common";

export const metadata = { title: "Connexion" };

export default async function NavetteLoginPage({ searchParams }: PageProps<"/navette/connexion">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const user = await getCurrentUser();
  if (user?.role === "client") redirect(next.startsWith("/navette") ? next : "/navette");
  const settings = await getNavetteSettings();
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="space-y-6">
      <TopBar back="/navette" />
      <div>
        <h1 className="text-[1.7rem] leading-tight font-bold">Bon retour</h1>
        <p className="mt-1 text-sm text-graphite/60">Votre numéro et votre code PIN à {settings.pinLength} chiffres.</p>
      </div>
      <LoginForm next={next} pinLength={settings.pinLength} />
      <div className="space-y-3 pt-2 text-center text-sm">
        <p>
          Nouveau sur SEN TRAJET Navette ?{" "}
          <Link href={`/navette/inscription${q}`} className="font-semibold text-gold-deep underline">
            Créer un compte
          </Link>
        </p>
        <p className="text-xs text-graphite/55">
          Code oublié ? Contactez l&apos;assistance SEN TRAJET : la réinitialisation par SMS arrivera avec la vérification du numéro.
        </p>
        <p className="text-xs text-graphite/55">
          Équipe SEN TRAJET ?{" "}
          <Link href="/connexion?next=/gestion-navette" className="underline">
            Connexion e-mail
          </Link>
        </p>
      </div>
    </div>
  );
}
