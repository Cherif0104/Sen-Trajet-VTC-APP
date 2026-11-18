import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "./db";

/** Octets d'une image de marque : fichier téléversé (/api/files/…) ou fichier de /public. */
export async function loadImageBytes(url: string | null | undefined): Promise<Uint8Array | null> {
  if (!url) return null;
  const m = url.match(/^\/api\/files\/([0-9a-f-]{36})$/i);
  if (m) return loadFileBytes(m[1]);
  if (!/^\/brand\/[\w.-]+\.png$/.test(url)) return null;
  try {
    return new Uint8Array(await readFile(path.join(process.cwd(), "public", url)));
  } catch {
    return null;
  }
}

export async function loadFileBytes(id: string | null | undefined): Promise<Uint8Array | null> {
  if (!id) return null;
  const db = await getDb();
  const [f] = await db.select({ data: schema.files.data, mime: schema.files.mime }).from(schema.files).where(eq(schema.files.id, id)).limit(1);
  if (!f || f.mime !== "image/png") return null;
  return new Uint8Array(f.data);
}
