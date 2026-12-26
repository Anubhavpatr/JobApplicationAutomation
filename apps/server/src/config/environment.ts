import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const envFile = path.join(projectRoot, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** What each role is called in logs. */
const ROLES = { all: "backend", app: "backend", ai: "ai-worker" } as const;
const role = (process.env.ROLE || "all") as keyof typeof ROLES;
if (!(role in ROLES)) throw new Error("ROLE must be all, app or ai");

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
  part: ROLES[role],
  /** Which work this program does: everything, everything except AI work, or only AI work. */
  role,
  kafkaBrokers: (process.env.KAFKA_BROKERS || "127.0.0.1:9192").split(","),
  /** Keeps test messages apart from the user's in the shared Kafka. */
  topicPrefix: process.env.KAFKA_PREFIX || "jobpilot.",
  /** Before the first repeat of a step that failed. Only tests change this. */
  firstPauseSeconds: Number(process.env.FIRST_PAUSE_SECONDS || 5),
  /** Used while no mail server is entered on the admin page. */
  smtp: {
    host: process.env.SMTP_HOST || "", port: Number(process.env.SMTP_PORT || 587), connection: process.env.SMTP_CONNECTION || "standard",
    sender: process.env.SMTP_SENDER || "", username: process.env.SMTP_USERNAME || "", password: process.env.SMTP_PASSWORD || "",
  },
  /** For paid plans (PLAN-3). Without both, nobody can pay. Only tests give another address. */
  stripe: { key: process.env.STRIPE_SECRET_KEY || "", webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "", address: process.env.STRIPE_ADDRESS || "" },
  /** Requests a minute (SEC-4): of all visitors at one address, of one account, and those of one account that use the AI. */
  limits: {
    visitorsPerMinute: Number(process.env.VISITORS_PER_MINUTE || 60), usersPerMinute: Number(process.env.USERS_PER_MINUTE || 300), aiPerMinute: Number(process.env.AI_PER_MINUTE || 20),
  },
  dashboardFolder: path.join(projectRoot, "apps/web/dist"),
};
