import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // Les tests ne doivent jamais atteindre une base distante, même si DATABASE_URL est chargée dans le terminal.
    env: { PGLITE_DIR: "memory", DATABASE_URL: "", SEED_DEMO: "1" },
  },
});
