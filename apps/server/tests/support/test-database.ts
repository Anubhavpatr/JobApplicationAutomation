import pg from "pg";

const ADMIN = "postgres://jobpilot:jobpilot@127.0.0.1:5544/jobpilot";
const TEST = "postgres://jobpilot:jobpilot@127.0.0.1:5544/jobpilot_test";

/** Starts every run with an empty database, built by the real migrations. */
export default async function setup() {
  const admin = new pg.Client({ connectionString: ADMIN });
  await admin.connect();
  await admin.query("drop database if exists jobpilot_test with (force)");
  await admin.query("create database jobpilot_test");
  await admin.end();
  process.env.DATABASE_URL = TEST;
  const { migrate } = await import("../../src/database/postgres/migrate.ts");
  const { pool } = await import("../../src/database/postgres/connection.ts");
  await migrate();
  const second = await migrate();
  if (second.length) throw new Error("Migrations ran twice");
  await pool.end();
}
