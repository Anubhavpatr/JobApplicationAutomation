import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { newestBackup } from "./backups.ts";
import { pool } from "./connection.ts";

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
const LOCK_ID = 7_240_611; // any fixed number: stops two processes migrating at once

const MOVES_DATA = "006_ownership.sql";
const NEWEST_BACKUP_HOURS = 24;

/** This migration rewrites all personal data, so it only starts if there is a recent copy, or nothing to lose. */
async function requireBackup(client: pg.PoolClient) {
  const { rows } = await client.query("select 1 from profile union all select 1 from applications union all select 1 from questions union all select 1 from provider_keys limit 1");
  if (!rows.length) return;
  const newest = await newestBackup();
  if (newest && Date.now() - newest.getTime() < NEWEST_BACKUP_HOURS * 60 * 60 * 1000) return;
  throw new Error('This update moves your existing data to a user account. Save a copy first with "npm run backup", then start again.');
}

/** Applies each numbered SQL file once, in order. */
export async function migrate(): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await client.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await client.query("select name from schema_migrations")).rows.map((row) => row.name));
    for (const name of (await readdir(folder)).filter((file) => file.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      if (name === MOVES_DATA) await requireBackup(client);
      try {
        await client.query("begin");
        await client.query(await readFile(path.join(folder, name), "utf8"));
        await client.query("insert into schema_migrations(name) values ($1)", [name]);
        await client.query("commit");
        applied.push(name);
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migration ${name} failed`, { cause: error });
      }
    }
    return applied;
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    client.release();
  }
}
