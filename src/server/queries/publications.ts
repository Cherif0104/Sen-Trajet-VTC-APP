import "server-only";
import { and, asc, desc, eq, gte, isNull, or } from "drizzle-orm";
import { getDb, schema } from "../db";

const { posts, destinations } = schema;

const visible = () => {
  const today = new Date().toISOString().slice(0, 10);
  return and(eq(posts.isPublished, true), or(isNull(posts.expiresAt), gte(posts.expiresAt, today)));
};

export type PublicPost = typeof posts.$inferSelect;

export async function listPublishedPosts(opts: { kind?: string; featured?: boolean; limit?: number } = {}) {
  const db = await getDb();
  return db
    .select()
    .from(posts)
    .where(and(visible(), opts.kind ? eq(posts.kind, opts.kind) : undefined, opts.featured ? eq(posts.isFeatured, true) : undefined))
    .orderBy(desc(posts.isFeatured), desc(posts.publishedAt))
    .limit(opts.limit ?? 60);
}

export async function getPublishedPost(slug: string) {
  const db = await getDb();
  const [row] = await db.select().from(posts).where(and(visible(), eq(posts.slug, slug))).limit(1);
  return row ?? null;
}

export async function listPublishedDestinations() {
  const db = await getDb();
  return db.select().from(destinations).where(eq(destinations.isPublished, true)).orderBy(asc(destinations.sortOrder), asc(destinations.name));
}

export async function getPublishedDestination(slug: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(destinations)
    .where(and(eq(destinations.isPublished, true), eq(destinations.slug, slug)))
    .limit(1);
  return row ?? null;
}
