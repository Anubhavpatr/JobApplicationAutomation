import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const envFile = path.join(projectRoot, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const environment = {
  projectRoot,
  /** Everything stays on this computer. Only the Docker image changes this, and its port is still published to this computer only. */
  host: process.env.HOST || "127.0.0.1",
  port: Number(process.env.PORT || 4100),
  /** The address in links that are emailed, and the only other address the dashboard may be opened at. */
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 4100}`).replace(/\/+$/, ""),
  /** Only used while there is no admin account (ACC-2). */
  adminUsername: process.env.ADMIN_USERNAME?.trim() || "",
  adminPassword: process.env.ADMIN_PASSWORD || "",
  databaseUrl: process.env.DATABASE_URL || "postgres://jobpilot:jobpilot@127.0.0.1:5544/jobpilot",
  qdrantUrl: process.env.QDRANT_URL || "http://127.0.0.1:6533",
  redisUrl: process.env.REDIS_URL || "redis://127.0.0.1:6479",
  /** Keeps test data apart from the user's in the shared vector database. */
  vectorPrefix: process.env.QDRANT_PREFIX || "",
  dataFolder: process.env.DATA_DIR || path.join(projectRoot, "data"),
  /** A browser to use instead of the installed Chrome. The Docker image sets it. */
  chromePath: process.env.CHROME_PATH || "",
  /** Where Prometheus reads measurements. Never part of the dashboard's address. */
  metricsPort: Number(process.env.METRICS_PORT || 4101),
  /** Where logs are sent besides the terminal. Empty means nowhere. */
  lokiUrl: process.env.LOKI_URL ?? "http://127.0.0.1:3110",
  /** The least important kind of log that the terminal shows: debug, info, warn or error. */
  terminalLogs: process.env.TERMINAL_LOGS || "info",
  /** What this program does, as a label for its logs. */
  part: "backend",
  dashboardFolder: path.join(projectRoot, "apps/web/dist"),
};
