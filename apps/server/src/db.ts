import pg from "pg";
import { config } from "./config.ts";

pg.types.setTypeParser(20, Number); // bigint -> number; ids here never pass 2^53
export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 24 });

export async function q<T = any>(text: string, values: unknown[] = []): Promise<T[]> {
  return (await pool.query(text, values)).rows as T[];
}
export async function one<T = any>(text: string, values: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(text, values))[0];
}
export const json = (v: unknown) => JSON.stringify(v);

const SCHEMA = `
create table if not exists settings (key text primary key, value jsonb not null);

create table if not exists sources (
  id bigserial primary key, ats text not null, token text not null, name text not null,
  enabled boolean not null default true, job_count int not null default 0,
  last_synced_at timestamptz, last_error text, unique (ats, token));

create table if not exists jobs (
  id bigserial primary key, source_id bigint not null references sources(id) on delete cascade,
  ats text not null, external_id text not null, company text not null, title text not null,
  location text not null default '', remote boolean not null default false,
  url text not null, apply_url text not null, description text not null default '',
  published_at timestamptz, first_seen timestamptz not null default now(), closed_at timestamptz,
  eligible boolean not null default false, embedded boolean not null default false,
  score real, matched_skills jsonb not null default '[]', missing_skills jsonb not null default '[]',
  hidden boolean not null default false, unique (source_id, external_id));
create index if not exists jobs_rank on jobs (score desc nulls last) where eligible and closed_at is null and not hidden;

create table if not exists applications (
  id bigserial primary key, job_id bigint not null unique references jobs(id),
  status text not null default 'queued', resume jsonb, resume_file text, resume_notes jsonb not null default '[]',
  fields jsonb not null default '[]', answers jsonb not null default '[]', fill_report jsonb not null default '[]',
  screenshot text, note text, attempts int not null default 0, auto_approved boolean not null default false,
  claimed_at timestamptz, clicked_at timestamptz, submitted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists applications_status on applications (status);

create table if not exists application_events (
  id bigserial primary key, application_id bigint not null references applications(id) on delete cascade,
  message text not null, at timestamptz not null default now());

create table if not exists questions (
  id bigserial primary key, norm text not null, scope text not null default 'global', text text not null,
  kind text not null, options jsonb not null default '[]', suggestion text,
  answer jsonb, answered_at timestamptz, created_at timestamptz not null default now(), unique (norm, scope));
create table if not exists application_questions (
  application_id bigint not null references applications(id) on delete cascade,
  question_id bigint not null references questions(id) on delete cascade,
  field_key text not null, primary key (application_id, field_key));
create index if not exists application_questions_q on application_questions (question_id);
`;

export async function migrate() {
  await pool.query(SCHEMA);
}
