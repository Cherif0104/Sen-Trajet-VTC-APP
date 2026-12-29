import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../auth";

/** Voyageur connecté, sinon renvoi vers la connexion navette (téléphone + PIN). */
export async function requireTraveller() {
  const user = await getCurrentUser();
  if (!user) {
    const path = (await headers()).get("x-pathname") ?? "/navette/mes-billets";
    redirect(`/navette/connexion?next=${encodeURIComponent(path)}`);
  }
  return user;
}
