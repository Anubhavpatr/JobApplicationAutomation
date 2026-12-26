import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests use their own databases and data folder, never the user's.
export const testEnvironment = {
  DATABASE_URL: "postgres://jobpilot:jobpilot@127.0.0.1:5544/jobpilot_test",
  DATA_DIR: path.join(tmpdir(), "jobpilot-test-data"),
  QDRANT_PREFIX: "test_",
  REDIS_URL: "redis://127.0.0.1:6479/1",
  ADMIN_USERNAME: "", ADMIN_PASSWORD: "", PUBLIC_URL: "http://localhost:4100",
  KAFKA_PREFIX: "test.", FIRST_PAUSE_SECONDS: "0.1",
  SMTP_HOST: "", VISITORS_PER_MINUTE: "100000", USERS_PER_MINUTE: "100000", AI_PER_MINUTE: "100000",
  STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "", STRIPE_ADDRESS: "",
  LOKI_URL: "", METRICS_PORT: "0", TERMINAL_LOGS: "warn",
  ANTHROPIC_API_KEY: "", GEMINI_API_KEY: "", GROQ_API_KEY: "", CUSTOM_AI_API_KEY: "",
};

const env = testEnvironment;

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts", "apps/extension/build/*.test.ts"], env, testTimeout: 15_000, sequence: { groupOrder: 0 } } },
      {
        // Each worker has its own databases. More workers at once would need too much memory, because many of these use Chrome.
        test: {
          name: "integration", include: ["apps/*/tests/**/*.test.ts"], globalSetup: "apps/server/tests/support/test-database.ts",
          setupFiles: "apps/server/tests/support/own-databases.ts", maxWorkers: 3, env, testTimeout: 15_000, sequence: { groupOrder: 1 },
        },
      },
      // Real Chrome, against the local test forms only.
      { test: { name: "browser", include: ["tests/*.test.ts"], env, testTimeout: 40_000, hookTimeout: 60_000, sequence: { groupOrder: 2 } } },
    ],
  },
});
