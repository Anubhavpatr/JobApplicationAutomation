import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { ADMIN_URL, TEMPLATE, urlOf } from "./test-database.ts";

/** Gives each test worker its own databases and data folder, so that test files can run side by side. */
const worker = Number(process.env.VITEST_POOL_ID ?? 1);
const database = `${TEMPLATE}_${worker}`;
const REDIS_DATABASES = 14; // number 0 belongs to the user, and 15 to the volume run

const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
if (!(await admin.query("select 1 from pg_database where datname = $1", [database])).rowCount) await admin.query(`create database ${database} template ${TEMPLATE}`);
await admin.end();

process.env.DATABASE_URL = urlOf(database);
process.env.KAFKA_PREFIX = `${database}.`;
process.env.QDRANT_PREFIX = `${database.replace("jobpilot_", "")}_`;
process.env.REDIS_URL = `redis://127.0.0.1:6479/${process.env.TEST_REDIS_DATABASE ?? ((worker - 1) % REDIS_DATABASES) + 1}`;
process.env.DATA_DIR = path.join(tmpdir(), `${TEMPLATE}-data`, String(worker));
