"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { fileUrl, storeFile, validateFile } from "../files";
import { adminAction, bool, buttonAction, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import { DESTINATION_KINDS, POST_KINDS } from "@/lib/domain";
import { slugify } from "@/lib/format";

async function uniqueSlug(table: typeof schema.posts | typeof schema.destinations, base: string, exceptId?: string | null) {
  const db = await getDb();
  const root = slugify(base).slice(0, 80) || "publication";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const rows = await db
      .select({ id: table.id })
      .from(table)
      .where(exceptId ? and(eq(table.slug, candidate), ne(table.id, exceptId)) : eq(table.slug, candidate))
      .limit(1);
    if (rows.length === 0) return candidate;
  }
  return `${root}-${Date.now()}`;
}

const lines = (v: string | null) =>
  (v ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);

function safeHref(v: string | null, field: string) {
  if (!v) return null;
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  if (/^https:\/\//.test(v)) return v;
  throw new UserError("Le lien doit commencer par / (page du site) ou https://", { cause: field });
}

/* ───────── Actualités, missions, offres et annonces ───────── */

export const savePost = adminAction("content.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const title = req(fd, "title", "Le titre");
  const kind = oneOf(fd, "kind", POST_KINDS, "actualite");
  const sponsor = str(fd, "sponsor");
  if (kind === "annonce" && !sponsor) throw new UserError("Indiquez l'annonceur : une annonce partenaire doit toujours être signalée comme telle.", { cause: "sponsor" });
  if (kind === "annonce" && !bool(fd, "sponsorConsent"))
    throw new UserError("Confirmez que l'annonceur a validé le contenu et l'utilisation de son nom.", { cause: "sponsorConsent" });
  const cover = fd.get("cover");
  let coverUrl: string | undefined;
  if (cover instanceof File && cover.size > 0) {
    const err = validateFile(cover, { imagesOnly: true });
    if (err) throw new UserError(err, { cause: "cover" });
    coverUrl = fileUrl(await storeFile(db, cover, { isPublic: true, entityType: "content", uploadedBy: user.id }));
  }
  const isPublished = bool(fd, "isPublished");
  const [before] = id ? await db.select().from(schema.posts).where(eq(schema.posts.id, id)) : [];
  const ctaLabel = str(fd, "ctaLabel");
  const ctaHref = safeHref(str(fd, "ctaHref"), "ctaHref");
  if (ctaLabel && !ctaHref) throw new UserError("Ajoutez le lien du bouton.", { cause: "ctaHref" });
  const data = {
    title,
    kind,
    excerpt: req(fd, "excerpt", "Le résumé"),
    body: str(fd, "body") ?? "",
    sponsor: kind === "annonce" ? sponsor : null,
    ctaLabel: ctaHref ? (ctaLabel ?? "En savoir plus") : null,
    ctaHref,
    isPublished,
    isFeatured: bool(fd, "isFeatured"),
    expiresAt: dateOrNull(fd, "expiresAt"),
    publishedAt: isPublished ? (before?.publishedAt ?? new Date()) : (before?.publishedAt ?? null),
    updatedAt: new Date(),
    ...(coverUrl ? { coverUrl } : bool(fd, "removeCover") ? { coverUrl: null } : {}),
  };
  let postId = id;
  if (id) await db.update(schema.posts).set(data).where(eq(schema.posts.id, id));
  else {
    const slug = await uniqueSlug(schema.posts, title);
    postId = (await db.insert(schema.posts).values({ ...data, slug, authorId: user.id }).returning({ id: schema.posts.id }))[0].id;
  }
  await audit(user.id, id ? "post.update" : "post.create", "post", postId, { kind, isPublished });
  revalidatePath("/", "layout");
  if (!id) return { ok: true, message: "Publication créée.", redirectTo: `/admin/actualites/${postId}` };
  return { ok: true, message: "Publication enregistrée." };
});

export const deletePost = buttonAction("content.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  await db.delete(schema.posts).where(eq(schema.posts.id, id));
  await audit(user.id, "post.delete", "post", id);
  revalidatePath("/", "layout");
  redirect("/admin/actualites");
});

/* ───────── Destinations (pages locales) ───────── */

export const saveDestination = adminAction("content.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const name = req(fd, "name", "Le nom");
  const seoDescription = str(fd, "seoDescription");
  if (seoDescription && seoDescription.length > 300) throw new UserError("Description trop longue (300 caractères maximum).", { cause: "seoDescription" });
  const data = {
    name,
    region: str(fd, "region"),
    kind: oneOf(fd, "kind", DESTINATION_KINDS, "ville"),
    headline: req(fd, "headline", "Le titre de page"),
    intro: req(fd, "intro", "L'introduction"),
    body: str(fd, "body") ?? "",
    useCases: lines(str(fd, "useCases")),
    nearby: lines(str(fd, "nearby")).map((s) => slugify(s)),
    seoTitle: str(fd, "seoTitle"),
    seoDescription,
    isPublished: bool(fd, "isPublished"),
    sortOrder: int(fd, "sortOrder") ?? 0,
    updatedAt: new Date(),
  };
  let destId = id;
  if (id) await db.update(schema.destinations).set(data).where(eq(schema.destinations.id, id));
  else {
    const slug = await uniqueSlug(schema.destinations, str(fd, "slug") ?? name);
    destId = (await db.insert(schema.destinations).values({ ...data, slug }).returning({ id: schema.destinations.id }))[0].id;
  }
  await audit(user.id, id ? "destination.update" : "destination.create", "destination", destId);
  revalidatePath("/", "layout");
  return { ok: true, message: id ? "Destination enregistrée." : "Destination ajoutée." };
});

export const deleteDestination = buttonAction("content.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  await db.delete(schema.destinations).where(eq(schema.destinations.id, id));
  await audit(user.id, "destination.delete", "destination", id);
  revalidatePath("/", "layout");
  return { ok: true, message: "Destination supprimée." };
});
