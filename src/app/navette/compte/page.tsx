import { BadgeCheck, CircleAlert } from "lucide-react";
import { AccountMenu } from "@/components/navette/account";
import { requireTraveller } from "@/server/navette/session";
import { getNavetteSettings } from "@/server/navette/common";
import { getDb, schema } from "@/server/db";
import { eq } from "drizzle-orm";

export const metadata = { title: "Mon compte" };

export default async function AccountPage() {
  const user = await requireTraveller();
  const settings = await getNavetteSettings();
  const [row] = await (await getDb())
    .select({ phone: schema.users.phone, verified: schema.users.phoneVerifiedAt })
    .from(schema.users)
    .where(eq(schema.users.id, user.id));
  const initials = user.fullName
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <div className="space-y-4 pt-3">
      <h1 className="text-[1.7rem] font-bold">Compte</h1>
      <section className="flex items-center gap-4 rounded-3xl bg-ink p-5 text-white">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-gold text-lg font-extrabold text-ink">{initials}</span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{user.fullName}</p>
          <p className="text-sm text-white/70">{row?.phone ?? user.phone}</p>
          {row?.verified ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-emerald-300">
              <BadgeCheck className="size-3.5" /> Numéro vérifié
            </p>
          ) : (
            <p className="mt-1 flex items-center gap-1 text-xs text-amber-300">
              <CircleAlert className="size-3.5" /> Numéro non vérifié (SMS pas encore disponible)
            </p>
          )}
        </div>
      </section>
      <AccountMenu
        pinLength={settings.pinLength}
        supportPhone={settings.supportPhone}
        policies={[settings.cancellationPolicy, settings.luggagePolicy]}
      />
    </div>
  );
}
