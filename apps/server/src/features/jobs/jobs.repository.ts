import type { Job, JobDetail, JobQuery, SearchPreferences } from "@jobpilot/contracts";
import { JOBS_PER_PAGE } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import { titleWords } from "./title-words.ts";

const ROWS_PER_INSERT = 200;

export interface StoredJob {
  externalId: string; title: string; titleWords: string[]; location: string; placeKeys: string[]; remote: boolean;
  url: string; formUrl: string; description: string; publishedAt: string | null;
}

export async function upsertJobs(sourceId: number, jobs: StoredJob[]) {
  for (let start = 0; start < jobs.length; start += ROWS_PER_INSERT) {
    await query(`insert into jobs(source_id, external_id, title, title_words, location, place_keys, remote, url, form_url, description, published_at)
      select $1, x."externalId", x.title, x."titleWords", x.location, x."placeKeys", x.remote, x.url, x."formUrl", x.description, x."publishedAt"
      from jsonb_to_recordset($2::jsonb) x("externalId" text, title text, "titleWords" text[], location text, "placeKeys" text[], remote boolean,
        url text, "formUrl" text, description text, "publishedAt" timestamptz)
      on conflict (source_id, external_id) do update set title = excluded.title, title_words = excluded.title_words, location = excluded.location,
        place_keys = excluded.place_keys, remote = excluded.remote, url = excluded.url, form_url = excluded.form_url, description = excluded.description,
        published_at = excluded.published_at, closed_at = null,
        has_vector = jobs.has_vector and (jobs.title, jobs.description) = (excluded.title, excluded.description),
        scored_for = case when (jobs.title, jobs.description) = (excluded.title, excluded.description) then jobs.scored_for end`,
      // Postgres cannot store the null character, which a few adverts contain.
      [sourceId, JSON.stringify(jobs.slice(start, start + ROWS_PER_INSERT)).replaceAll("\\u0000", "")]);
  }
}

export async function closeJobsExcept(sourceId: number, openIds: string[]) {
  await query("update jobs set closed_at = now() where source_id = $1 and closed_at is null and external_id <> all($2)", [sourceId, openIds]);
}

/** Collects values for a statement and returns the placeholder for each. */
function parameters() {
  const values: unknown[] = [];
  return { values, add: (value: unknown) => `$${values.push(value)}` };
}
type Add = ReturnType<typeof parameters>["add"];

const OPEN = "jobs.closed_at is null and sources.enabled";

function titleFilter(preferences: SearchPreferences, add: Add): string {
  const containing = (titles: string[]) => titles.map(titleWords).filter((words) => words.length).map((words) => `jobs.title_words @> ${add(words)}::text[]`);
  const wanted = containing(preferences.titles);
  const excluded = containing(preferences.excludedWords);
  return [wanted.length ? `(${wanted.join(" or ")})` : "true", ...excluded.map((condition) => `not ${condition}`)].join(" and ");
}

/** The position of the best preferred place, or null if the job is in none of them. */
function placeRank({ places, includeUnplacedRemote }: SearchPreferences, add: Add): string {
  if (!places.length) return "0";
  const chosen = add(places.map((place) => place.key));
  // A place contains everything below it. A remote job "in Australia" can also be done from Melbourne.
  return `coalesce((select min(wanted.position) from unnest(${chosen}::text[]) with ordinality wanted(key, position), unnest(jobs.place_keys) job(key)
    where job.key = wanted.key or starts_with(job.key, wanted.key || '.') or (jobs.remote and starts_with(wanted.key, job.key || '.')))
    ${includeUnplacedRemote ? `, case when jobs.remote and jobs.place_keys = '{}' then ${places.length + 1} end` : ""})`;
}

/** Open jobs that pass every filter, each with its place_rank. */
function matchingJobs(preferences: SearchPreferences, add: Add): string {
  const age = preferences.maxAgeDays ? `and jobs.published_at > now() - make_interval(days => ${add(preferences.maxAgeDays)})` : "";
  return `select * from (
    select jobs.*, sources.board, sources.company, ${placeRank(preferences, add)} as place_rank
    from jobs join sources on sources.id = jobs.source_id
    where ${OPEN} and ${titleFilter(preferences, add)} ${preferences.remoteOnly ? "and jobs.remote" : ""} ${age}
  ) candidates where place_rank is not null`;
}

const JOB_COLUMNS = `id::int, board, company, title, location, remote, url, published_at as "publishedAt", score,
  matched_skills as "matchedSkills", missing_skills as "missingSkills",
  (select a.id::int from applications a where a.job_id = found.id) as "applicationId", (select a.state from applications a where a.job_id = found.id) as "applicationState"`;
/** Dates arrive as Date objects, but the contract sends text. */
const toText = <Row extends { publishedAt: unknown }>(row: Row) => ({ ...row, publishedAt: (row.publishedAt as Date | null)?.toISOString() ?? null });

export async function listJobs(preferences: SearchPreferences, { page, search }: JobQuery, resume: string | null): Promise<{ total: number; unscored: number; jobs: Job[] }> {
  const { values, add } = parameters();
  const matching = matchingJobs(preferences, add);
  const text = search ? `where title || ' ' || company ilike ${add(`%${search.replace(/[\\%_]/g, "\\$&")}%`)}` : "";
  const fingerprint = add(resume);
  const found = `with matching as (${matching}), found as (select *, scored_for is distinct from ${fingerprint} as unscored from matching ${text})`;
  const [counts] = await query<{ total: number; unscored: number }>(`${found} select count(*)::int total, (count(*) filter (where unscored))::int unscored from found`, values);
  const jobs = await query<Job>(`${found} select ${JOB_COLUMNS.replace("score,", "case when unscored then null else score end as score,")} from found
    order by place_rank, unscored, found.score desc nulls last, published_at desc nulls last, id limit ${JOBS_PER_PAGE} offset ${add((page - 1) * JOBS_PER_PAGE)}`, values);
  return { ...counts, jobs: jobs.map(toText) };
}

export async function readJob(id: number): Promise<JobDetail | undefined> {
  const rows = await query<JobDetail>(`select ${JOB_COLUMNS}, description, closed_at is not null as closed
    from (select jobs.*, board, company from jobs join sources on sources.id = jobs.source_id where jobs.id = $1) found`, [id]);
  return rows.map(toText)[0];
}

export interface Candidate { id: number; company: string }

/** Matching jobs without an application, best first. */
export async function findCandidates(preferences: SearchPreferences, resume: string, minScore: number): Promise<Candidate[]> {
  const { values, add } = parameters();
  return query(`select id::int, company from (${matchingJobs(preferences, add)}) found where scored_for = ${add(resume)} and score >= ${add(minScore)}
    and not exists (select 1 from applications a where a.job_id = found.id) order by place_rank, score desc, published_at desc nulls last, id`, values);
}

/** Those of the given jobs that are open and have no application, in the given order. */
export const readCandidates = (ids: number[]) => query<Candidate>(`select jobs.id::int, company from jobs join sources on sources.id = jobs.source_id
  where jobs.id = any($1) and closed_at is null and not exists (select 1 from applications a where a.job_id = jobs.id) order by array_position($1::bigint[], jobs.id)`, [ids]);

export interface ApplicationJob { id: number; company: string; title: string; location: string; placeKeys: string[]; description: string; formUrl: string; closed: boolean }

export async function readApplicationJob(id: number): Promise<ApplicationJob | undefined> {
  return (await query<ApplicationJob>(`select jobs.id::int, company, title, location, place_keys as "placeKeys", description, form_url as "formUrl", closed_at is not null as closed
    from jobs join sources on sources.id = jobs.source_id where jobs.id = $1`, [id]))[0];
}

export interface UnscoredJob { id: number; title: string; description: string; hasVector: boolean }

export async function nextUnscored(preferences: SearchPreferences, resume: string, limit: number): Promise<UnscoredJob[]> {
  const { values, add } = parameters();
  return query(`select id::int, title, description, has_vector as "hasVector" from (${matchingJobs(preferences, add)}) matching
    where scored_for is distinct from ${add(resume)} order by place_rank, published_at desc nulls last limit ${add(limit)}`, values);
}

export async function markVectorsSaved(ids: number[]) {
  await query("update jobs set has_vector = true where id = any($1)", [ids]);
}

export interface JobScore { id: number; score: number; matched: string[]; missing: string[] }

export async function writeScores(scores: JobScore[], resume: string) {
  await query(`update jobs set score = x.score, matched_skills = x.matched, missing_skills = x.missing, scored_for = $2
    from jsonb_to_recordset($1::jsonb) x(id bigint, score real, matched text[], missing text[]) where jobs.id = x.id`, [JSON.stringify(scores), resume]);
}

export async function countBySource(preferences: SearchPreferences): Promise<Map<number, { open: number; matching: number }>> {
  const { values, add } = parameters();
  const rows = await query<{ id: number; open: number; matching: number }>(`with matching as (${matchingJobs(preferences, add)})
    select source_id::int id, count(*)::int open, (count(*) filter (where id in (select id from matching)))::int matching from jobs where closed_at is null group by source_id`, values);
  return new Map(rows.map(({ id, ...counts }) => [id, counts]));
}

/** Counts jobs with the wanted titles in every place, wherever it is. */
export async function countByPlace(preferences: SearchPreferences): Promise<{ key: string; jobs: number }[]> {
  const { values, add } = parameters();
  return query(`select key, count(*)::int jobs from (
      select distinct jobs.id, place.key from jobs join sources on sources.id = jobs.source_id, unnest(place_keys) named(key),
        lateral (values (named.key), (split_part(named.key, '.', 1))) place(key)
      where ${OPEN} and ${titleFilter(preferences, add)}
    ) named group by key order by jobs desc, key limit 100`, values);
}
