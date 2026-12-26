import { defineConfig } from "vitest/config";
import { testEnvironment } from "./vitest.config.ts";

process.env.TEST_NAME = "jobpilot_volume";
process.env.TEST_REDIS_DATABASE = "15";

/** The run of many applications. It takes long, so it is not part of `npm test`. Start it with `npm run test:volume`. */
export default defineConfig({
  test: {
    include: ["tests/volume/*.test.ts"], env: testEnvironment, maxWorkers: 1,
    globalSetup: "apps/server/tests/support/test-database.ts", setupFiles: "apps/server/tests/support/own-databases.ts",
  },
});
