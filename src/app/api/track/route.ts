import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

const UUID = /^[0-9a-f-]{36}$/;

/** Compteur anonyme de consultations du catalogue (aucune donnée personnelle, agrégé par jour). */
export async function POST(request: Request) {
  if (/bot|crawl|spider|slurp|lighthouse|headless/i.test(request.headers.get("user-agent") ?? "")) return new Response(null, { status: 204 });
  let body: unknown;
  try {
    body = JSON.parse((await request.text()).slice(0, 500));
  } catch {
    return new Response(null, { status: 400 });
  }
  const { kind, id } = (body ?? {}) as { kind?: unknown; id?: unknown };
  if ((kind !== "vehicle" && kind !== "category") || typeof id !== "string" || !UUID.test(id)) return new Response(null, { status: 400 });
  const db = await getDb();
  const table = kind === "vehicle" ? schema.vehicles : schema.categories;
  const exists = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id))).limit(1);
  if (!exists.length) return new Response(null, { status: 404 });
  const day = new Date().toISOString().slice(0, 10);
  await db
    .insert(schema.catalogViews)
    .values({ day, kind, key: id, views: 1 })
    .onConflictDoUpdate({ target: [schema.catalogViews.day, schema.catalogViews.kind, schema.catalogViews.key], set: { views: sql`${schema.catalogViews.views} + 1` } });
  return new Response(null, { status: 204 });
}
