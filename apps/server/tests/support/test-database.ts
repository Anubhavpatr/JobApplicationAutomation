import pg from "pg";

/** The volume run has its own name, so that it can run beside the other tests. */
export const TEMPLATE = process.env.TEST_NAME ?? "jobpilot_test";
export const urlOf = (database: string) => `postgres://jobpilot:jobpilot@127.0.0.1:5544/${database}`;
export const ADMIN_URL = urlOf("jobpilot");

/** Starts every run with an empty database, built by the real migrations. Each test worker gets a copy of it. */
export default async function setup() {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  const old = await admin.query<{ name: string }>("select datname as name from pg_database where datname ~ $1", [`^${TEMPLATE}(_[0-9]+)?$`]);
  for (const { name } of old.rows) await admin.query(`drop database ${name} with (force)`);
  await admin.query(`create database ${TEMPLATE}`);
  await admin.end();
  process.env.DATABASE_URL = urlOf(TEMPLATE);
  const { migrate } = await import("../../src/database/postgres/migrate.ts");
  const { pool } = await import("../../src/database/postgres/connection.ts");
  await migrate();
  const second = await migrate();
  if (second.length) throw new Error("Migrations ran twice");
  await pool.end(); // a database can only be copied while nobody uses it
}
