import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FirstLoginForm } from "@/components/app/profile-forms";
import { getCurrentUser } from "@/server/auth";
import { homeFor } from "@/lib/permissions";
import { postponeFirstPassword } from "@/server/actions/account";
import { logout } from "@/server/actions/public";

export const metadata: Metadata = { title: "Première connexion", robots: { index: false } };

export default async function FirstLoginPage({ searchParams }: PageProps<"/premiere-connexion">) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/connexion");
  const home = homeFor(user.role);
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") && sp.next !== "/premiere-connexion" ? sp.next : home;
  if (!user.mustChangePassword) redirect(next);
  return (
    <section className="flex min-h-svh items-center justify-center bg-white px-5 pt-[4.25rem] pb-12">
      <div className="w-full max-w-md space-y-8">
        <div className="space-y-2">
          <h1 className="font-display text-4xl font-semibold">Bienvenue {user.fullName.split(" ")[0]}</h1>
          <p className="text-muted-foreground">
            Votre accès a été créé par l&apos;équipe SENTRAJET avec un mot de passe provisoire. Choisissez maintenant votre mot de passe personnel : vous l&apos;utiliserez à chaque connexion avec l&apos;identifiant{" "}
            <strong className="text-foreground">{user.email}</strong>.
          </p>
        </div>
        <FirstLoginForm next={next} />
        <div className="space-y-3 border-t border-border pt-5 text-sm">
          <form action={postponeFirstPassword}>
            <input type="hidden" name="next" value={next} />
            <button type="submit" className="w-full rounded-lg border border-border px-4 py-2.5 font-medium hover:bg-mist">
              Plus tard : continuer avec le mot de passe reçu
            </button>
          </form>
          <p className="text-xs text-muted-foreground">Le changement vous sera de nouveau proposé à la prochaine connexion. Le mot de passe reçu reste valable 14 jours.</p>
          <form action={logout}>
            <button type="submit" className="w-full text-center text-muted-foreground underline hover:text-foreground">
              Se déconnecter
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
