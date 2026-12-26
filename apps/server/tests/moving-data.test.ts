import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ADMIN_URL, TEMPLATE, urlOf } from "./support/test-database.ts";

// Uses a database of its own, in the state from before there were accounts.
const NAME = `${TEMPLATE}_90`;
const folder = path.join(import.meta.dirname, "../src/database/postgres/migrations");
let old: pg.Client;
async function asAdmin(...statements: string[]) {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  for (const statement of statements) await admin.query(statement);
  await admin.end();
}

beforeAll(async () => {
  await asAdmin(`drop database if exists ${NAME} with (force)`, `create database ${NAME}`);
  old = new pg.Client({ connectionString: urlOf(NAME) });
  await old.connect();
  await old.query("create table schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  for (const name of (await readdir(folder)).filter((file) => file < "005").sort()) {
    await old.query(await readFile(path.join(folder, name), "utf8"));
    await old.query("insert into schema_migrations(name) values ($1)", [name]);
  }
  await old.query(`
    insert into settings(value) values ('{"workers": 7, "syncIntervalHours": 12, "perCompanyLimit": 5}');
    insert into provider_keys(provider, encrypted_key) values ('groq', 'secret');
    insert into profile(facts, resume) values ('{"fullName": "Asha Rao"}', '{"skills": ["Java"]}');
    update search_preferences set value = '{"titles": ["Engineer"], "places": [{"key": "IN", "label": "India"}]}';
    insert into sources(board, company_id, company, enabled) values ('lever', 'one', 'One', true), ('lever', 'two', 'Two', false);
    insert into jobs(source_id, external_id, title, title_words, location, url, form_url, remote, description, place_keys, score, matched_skills, missing_skills, scored_for)
      select 1, n::text, 'Job ' || n, '{job}', 'Pune', 'https://example.com', 'https://example.com', false, 'Java', '{}', 0.5, '{Java}', '{}', 'print' from generate_series(1, 20) n;
    insert into applications(job_id, state) select id, 'submitted' from jobs where id <= 12;
    insert into application_events(application_id, message) select id, 'Queued' from applications;
    insert into questions(wording, scope, options, applies_to, text, help, kind, multiple, max_length, answer, answered_at) select 'question ' || n, '', '[]', '', 'Question ' || n, '', 'text', false, 0, '["Yes"]', now() from generate_series(1, 3) n;
    insert into application_questions(application_id, question_id) select a.id, q.id from applications a, questions q where a.id <= 5;`);
  vi.stubEnv("DATABASE_URL", urlOf(NAME));
  vi.resetModules();
});
afterAll(async () => {
  const { pool } = await import("../src/database/postgres/connection.ts");
  await pool.end();
  await old.end();
  await asAdmin(`drop database if exists ${NAME} with (force)`);
  vi.unstubAllEnvs();
});
const count = async (table: string) => Number((await old.query(`select count(*) from ${table}`)).rows[0].count);

it("does not move anything without a recent backup, then moves everything to one account", async () => {
  const { migrate } = await import("../src/database/postgres/migrate.ts");
  const { BACKUP_FOLDER, backupName } = await import("../src/database/postgres/backups.ts");
  const { environment } = await import("../src/config/environment.ts");
  expect(environment.databaseUrl).toContain(NAME);
  await rm(BACKUP_FOLDER, { recursive: true, force: true });
  await expect(migrate()).rejects.toThrow(/npm run backup/);
  expect([await count("profile"), await count("applications")]).toEqual([1, 12]);
  await mkdir(BACKUP_FOLDER, { recursive: true });
  const backup = path.join(BACKUP_FOLDER, backupName(new Date()));
  await writeFile(backup, "");
  await expect(migrate()).rejects.toThrow(/npm run backup/); // an empty file is not a backup
  await writeFile(backup, "copy");
  expect(await migrate()).toContain("006_ownership.sql");

  const { rows: [owner] } = await old.query("select id, role, email, password_hash, holds_moved_data from accounts");
  expect(owner).toMatchObject({ role: "user", email: null, password_hash: null, holds_moved_data: true });
  const counts: Record<string, number> = {};
  for (const table of ["applications", "application_events", "questions", "application_questions", "job_scores", "resume_versions", "own_ai_keys", "sources_turned_off"]) counts[table] = await count(table);
  expect(counts).toEqual({ applications: 12, application_events: 12, questions: 3, application_questions: 15, job_scores: 20, resume_versions: 1, own_ai_keys: 1, sources_turned_off: 1 });
  expect(await count(`applications where user_id <> ${owner.id} or resume_version_id is null or search_used -> 'titles' <> '["Engineer"]'`)).toBe(0);
  expect((await old.query("select value from system_settings")).rows[0].value).toEqual({ workers: 7, syncIntervalHours: 12 });
  expect((await old.query("select value from user_settings")).rows[0].value).toEqual({ perCompanyLimit: 5 });
  expect(await migrate()).toEqual([]);
});
