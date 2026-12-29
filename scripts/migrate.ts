/**
 * Applique les migrations, verrouille les tables (RLS sans politique) et insère
 * les données de référence + le super administrateur défini par variables d'environnement.
 * Utilisé par `npm run vercel-build` et `npm run db:migrate`.
 *
 * Garde-fou : un environnement autre que la production (Preview, développement, poste local)
 * n'applique jamais de migration ni de données sur la base de production. Pour migrer la
 * production à la main, l'environnement doit être explicitement `VERCEL_ENV=production`.
 */
import { existsSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as schema from "../src/server/db/schema";
import { seedAdmin, seedBase, seedDemo } from "../src/server/db/seed";
import { seedNavetteTest } from "../src/server/db/navette-seed";
import { deploymentEnv, describeDatabaseUrl, isProductionDeployment, nonProductionOnProductionDb } from "../src/server/db/target";
import type { DB } from "../src/server/db";

for (const file of [".env.production.local", ".env.local"]) {
  if (!process.env.DATABASE_URL && existsSync(file)) process.loadEnvFile(file);
}

async function main() {
  const url = process.env.DATABASE_URL;
  const target = describeDatabaseUrl(url);
  console.log(`Environnement : ${deploymentEnv()} · base : ${url ? `${target.ref ?? "inconnue"}${target.isProduction ? " (production)" : ""}` : "aucune (PGlite locale)"}`);
  if (!url) {
    console.log("DATABASE_URL absent : migrations ignorées (la base locale PGlite se migre au démarrage).");
    return;
  }
  if (nonProductionOnProductionDb()) {
    console.log("Preview pointe vers la base de production : migrations ignorées. Le build continue ; l'application utilisera une base isolée en mémoire avec des données fictives.");
    return;
  }
  const client = postgres(url, { max: 1, max_pipeline: 1, prepare: false, onnotice: () => {} });
  const db = drizzle(client, { schema }) as unknown as DB;
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
    await client`
      do $$
      declare t record;
      begin
        for t in select tablename from pg_tables where schemaname = 'public' loop
          execute format('alter table public.%I enable row level security', t.tablename);
        end loop;
        if exists (select 1 from pg_roles where rolname = 'anon') then
          execute 'revoke all on all tables in schema public from anon, authenticated';
          execute 'revoke all on all sequences in schema public from anon, authenticated';
        end if;
      end $$;
    `;
    await seedBase(db);
    const admin = await seedAdmin(db);
    // Base de préproduction dédiée : comptes et données de test fictifs, seulement sur demande.
    if (!isProductionDeployment() && !target.isProduction && process.env.SEED_DEMO === "1") {
      await seedDemo(db);
      await seedNavetteTest(db);
      console.log("Données de test fictives chargées (préproduction).");
    }
    console.log(admin ? `Super administrateur créé : ${admin}` : "Migrations et données de référence à jour.");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
