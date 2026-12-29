/**
 * Identification de la base visée, sans jamais exposer l'URL, l'utilisateur ni le mot de passe.
 * Partagé par le serveur et par `scripts/migrate.ts` (pas d'import `server-only`).
 */

/** Projet Supabase de production : jamais migré, alimenté ni modifié depuis un autre environnement que la production. */
export const PRODUCTION_DB_REF = "krlxtssllnsycrkwnzrm";

export type DatabaseTarget = {
  /** Référence du projet Supabase (« abcd… ») ou hôte si la base n'est pas chez Supabase. */
  ref: string | null;
  host: string | null;
  isProduction: boolean;
};

export function describeDatabaseUrl(url: string | null | undefined): DatabaseTarget {
  if (!url) return { ref: null, host: null, isProduction: false };
  let host: string | null = null;
  let user = "";
  try {
    const u = new URL(url);
    host = u.hostname;
    user = decodeURIComponent(u.username);
  } catch {
    host = null;
  }
  // Pooler Supabase : utilisateur « postgres.<ref> » ; connexion directe : hôte « db.<ref>.supabase.co ».
  const ref = user.match(/^postgres\.([a-z0-9]{20})$/)?.[1] ?? host?.match(/^db\.([a-z0-9]{20})\.supabase\.co$/)?.[1] ?? null;
  return { ref: ref ?? host, host, isProduction: url.includes(PRODUCTION_DB_REF) };
}

/** Environnement de déploiement : « production », « preview », « development » (Vercel) ou « local ». */
export function deploymentEnv(env: NodeJS.ProcessEnv = process.env): string {
  return env.VERCEL_ENV || (env.VERCEL ? "inconnu" : "local");
}

export const isProductionDeployment = (env: NodeJS.ProcessEnv = process.env) => env.VERCEL_ENV === "production";

/** Vrai quand un environnement autre que la production reçoit l'adresse de la base de production. */
export function nonProductionOnProductionDb(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.DATABASE_URL && !isProductionDeployment(env) && describeDatabaseUrl(env.DATABASE_URL).isProduction;
}
