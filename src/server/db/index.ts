import "server-only";
import { drizzle as drizzlePg, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { deploymentEnv, describeDatabaseUrl, nonProductionOnProductionDb } from "./target";

export type DB = PostgresJsDatabase<typeof schema>;

type Holder = { db?: Promise<DB> };
const g = globalThis as unknown as { __sentrajetDb?: Holder };
const holder: Holder = (g.__sentrajetDb ??= {});

/** Base réellement utilisée par ce processus, pour le diagnostic (jamais l'URL ni un secret). */
export type DbMode = { kind: "postgres"; ref: string | null; isProduction: boolean } | { kind: "pglite"; reason: "local" | "isolation" };

export function dbMode(): DbMode {
  const url = process.env.DATABASE_URL;
  if (!url) return { kind: "pglite", reason: "local" };
  if (nonProductionOnProductionDb()) return { kind: "pglite", reason: "isolation" };
  const t = describeDatabaseUrl(url);
  return { kind: "postgres", ref: t.ref, isProduction: t.isProduction };
}

async function createLocalDb(forceMemory = false): Promise<DB> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  // Pendant `next build`, plusieurs processus préparent les pages : une base en mémoire évite de verrouiller celle du serveur de dev.
  // Sur Vercel, le disque n'est pas inscriptible : la base isolée vit en mémoire.
  const dir = forceMemory || process.env.VERCEL ? "memory" : process.env.PGLITE_DIR ?? (process.env.NEXT_PHASE === "phase-production-build" ? "memory" : ".data/pglite");
  if (dir !== "memory") (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir === "memory" ? undefined : dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  const { seedBase, seedDemo } = await import("./seed");
  const { seedNavetteTest } = await import("./navette-seed");
  await seedBase(db as unknown as DB);
  if (forceMemory || process.env.SEED_DEMO !== "0") {
    await seedDemo(db as unknown as DB);
    await seedNavetteTest(db as unknown as DB);
  }
  return db as unknown as DB;
}

function createRemoteDb(url: string): DB {
  const client = postgres(url, {
    max: Number(process.env.DB_POOL_MAX ?? 5),
    prepare: false,
    // Supavisor (pooler Supabase, port 6543) bloque les requêtes envoyées en pipeline.
    max_pipeline: 1,
    query_timeout: 20,
    idle_timeout: 20,
    connect_timeout: 15,
  });
  return drizzlePg(client, { schema });
}

export function getDb(): Promise<DB> {
  if (!holder.db) {
    const url = process.env.DATABASE_URL;
    if (url && nonProductionOnProductionDb()) {
      // Un déploiement autre que la production ne lit ni n'écrit jamais la base de production :
      // il travaille sur une base isolée, en mémoire, remplie de données fictives.
      console.warn(`[${deploymentEnv()}] DATABASE_URL désigne la base de production : base isolée en mémoire utilisée à la place.`);
      holder.db = createLocalDb(true);
    } else {
      holder.db = url ? Promise.resolve(createRemoteDb(url)) : createLocalDb();
    }
    holder.db.catch(() => {
      holder.db = undefined;
    });
  }
  return holder.db;
}

export { schema };
