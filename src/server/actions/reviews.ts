"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { assertRole } from "../auth";
import { getDb, schema } from "../db";
import { audit, notifyStaff } from "../core";
import { buttonAction, str, UserError, isCrossSite, CROSS_SITE } from "../admin/util";
import { myCustomerIds } from "../queries/client";
import { fail, type ActionState } from "@/lib/action-state";
import { REVIEW_CRITERIA } from "@/lib/catalog";
import type { ReviewRatings } from "../db/schema";

const star = (fd: FormData, key: string) => {
  const n = Number(fd.get(key));
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

/** Avis d'un client sur une mission terminée : un seul par mission, publié après modération. */
export async function submitReview(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (await isCrossSite()) return fail(fd, CROSS_SITE);
  const user = await assertRole("client");
  const missionId = String(fd.get("missionId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(missionId)) return fail(fd, "Mission introuvable.");
  const db = await getDb();
  const ids = await myCustomerIds(user.id);
  const m = schema.missions;
  const [mission] = await db
    .select({ id: m.id, vehicleId: m.vehicleId, customerId: m.customerId, driverId: m.driverId, status: m.status })
    .from(m)
    .leftJoin(schema.requests, eq(schema.requests.id, m.requestId))
    .where(and(eq(m.id, missionId), ids.length ? or(inArray(m.customerId, ids), eq(schema.requests.userId, user.id)) : eq(schema.requests.userId, user.id)))
    .limit(1);
  if (!mission || !mission.vehicleId) return fail(fd, "Cette prestation ne vous est pas rattachée.");
  if (mission.status !== "terminee") return fail(fd, "Vous pourrez donner votre avis une fois la prestation terminée.");

  const ratings: ReviewRatings = {};
  const errors: Record<string, string> = {};
  for (const c of REVIEW_CRITERIA) {
    const v = star(fd, `r_${c.value}`);
    if (v === null) errors[`r_${c.value}`] = "Choisissez une note";
    else ratings[c.value] = v;
  }
  const serviceRating = star(fd, "serviceRating");
  if (serviceRating === null) errors.serviceRating = "Choisissez une note";
  const driverRating = mission.driverId ? star(fd, "driverRating") : null;
  if (mission.driverId && driverRating === null) errors.driverRating = "Choisissez une note";
  const comment = (str(fd, "comment") ?? "").slice(0, 1500) || null;
  if (Object.keys(errors).length) return fail(fd, "Notez chaque critère de 1 à 5 étoiles.", errors);

  const values = Object.values(ratings) as number[];
  const vehicleRating = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
  const parts = user.fullName.trim().split(/\s+/);
  const authorName = parts.length > 1 ? `${parts[0]} ${parts.at(-1)![0]}.` : parts[0];
  try {
    await db.insert(schema.vehicleReviews).values({
      vehicleId: mission.vehicleId,
      missionId: mission.id,
      customerId: mission.customerId,
      userId: user.id,
      authorName,
      ratings,
      vehicleRating,
      serviceRating,
      driverRating,
      comment,
      verified: true,
      status: "en_attente",
    });
  } catch (e) {
    const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") return fail(fd, "Vous avez déjà donné votre avis sur cette prestation. Merci !");
    throw e;
  }
  await notifyStaff(db, "reviews.manage", "Nouvel avis client à modérer", `${authorName} · ${vehicleRating}/5`, "/admin/avis");
  await audit(user.id, "review.create", "mission", mission.id);
  revalidatePath("/espace/avis");
  return { ok: true, message: "Merci ! Votre avis sera publié après vérification par notre équipe." };
}

/** Signalement public d'un avis : la direction le revoit, l'avis n'est pas masqué automatiquement. */
export async function reportReview(fd: FormData): Promise<{ ok: boolean; message: string }> {
  if (await isCrossSite()) return { ok: false, message: CROSS_SITE };
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { ok: false, message: "Avis introuvable." };
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300) || "Sans précision";
  const jar = await cookies();
  const done = (jar.get("st_reported")?.value ?? "").split(".").filter(Boolean);
  if (done.includes(id.slice(0, 8))) return { ok: true, message: "Vous avez déjà signalé cet avis. Merci." };
  const db = await getDb();
  const [row] = await db
    .update(schema.vehicleReviews)
    .set({ reportCount: sql`${schema.vehicleReviews.reportCount} + 1`, lastReportReason: reason })
    .where(and(eq(schema.vehicleReviews.id, id), eq(schema.vehicleReviews.status, "publie")))
    .returning({ id: schema.vehicleReviews.id, n: schema.vehicleReviews.reportCount });
  if (!row) return { ok: false, message: "Avis introuvable." };
  jar.set("st_reported", [...done.slice(-30), id.slice(0, 8)].join("."), { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  if (row.n === 1) await notifyStaff(db, "reviews.manage", "Avis signalé par un visiteur", reason, "/admin/avis?filtre=signales");
  return { ok: true, message: "Merci, notre équipe va examiner cet avis." };
}

export const moderateReview = buttonAction("reviews.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const decision = String(fd.get("decision"));
  if (!["publie", "rejete", "garder"].includes(decision)) throw new UserError("Décision inconnue.");
  const [r] = await db.select().from(schema.vehicleReviews).where(eq(schema.vehicleReviews.id, id)).limit(1);
  if (!r) throw new UserError("Avis introuvable.");
  const now = new Date();
  if (decision === "garder") {
    await db.update(schema.vehicleReviews).set({ reportCount: 0, lastReportReason: null, moderatedBy: user.id, moderatedAt: now }).where(eq(schema.vehicleReviews.id, id));
  } else {
    await db
      .update(schema.vehicleReviews)
      .set({ status: decision, moderatedBy: user.id, moderatedAt: now, reportCount: 0, lastReportReason: null, publishedAt: decision === "publie" ? (r.publishedAt ?? now) : null })
      .where(eq(schema.vehicleReviews.id, id));
  }
  await audit(user.id, `review.${decision}`, "vehicle", r.vehicleId);
  revalidatePath("/admin/avis");
  revalidatePath("/vehicules", "layout");
  return { ok: true, message: decision === "publie" ? "Avis publié." : decision === "rejete" ? "Avis refusé : il n'est pas affiché." : "Signalements levés, l'avis reste publié." };
});
