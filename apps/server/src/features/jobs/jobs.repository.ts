import type { Job, JobDetail, JobQuery, SearchPreferences } from "@jobpilot/contracts";
import { JOBS_PER_PAGE } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { titleWords } from "./title-words.ts";

const ROWS_PER_INSERT = 200;

export interface StoredJob {
  externalId: string; title: string; titleWords: string[]; location: string; placeKeys: string[]; remote: boolean;
  url: string; formUrl: string; description: string; publishedAt: string | null;
}

export async function upsertJobs(sourceId: number, jobs: StoredJob[]) {
  for (let start = 0; start < jobs.length; start += ROWS_PER_INSERT) {
    // Postgres cannot store the null character, which a few adverts contain.
    const values = [sourceId, JSON.stringify(jobs.slice(start, start + ROWS_PER_INSERT)).replaceAll("\\u0000", "")];
    await inTransaction(async () => {
      await query(`delete from job_scores using jobs join jsonb_to_recordset($2::jsonb) x("externalId" text, title text, description text) on x."externalId" = jobs.external_id
        where jobs.source_id = $1 and job_scores.job_id = jobs.id and (jobs.title, jobs.description) is distinct from (x.title, x.description)`, values);
      await query(`insert into jobs(source_id, external_id, title, title_words, location, place_keys, remote, url, form_url, description, published_at)
      select $1, x."externalId", x.title, x."titleWords", x.location, x."placeKeys", x.remote, x.url, x."formUrl", x.description, x."publishedAt"
      from jsonb_to_recordset($2::jsonb) x("externalId" text, title text, "titleWords" text[], location text, "placeKeys" text[], remote boolean,
        url text, "formUrl" text, description text, "publishedAt" timestamptz)
      on conflict (source_id, external_id) do update set title = excluded.title, title_words = excluded.title_words, location = excluded.location,
        place_keys = excluded.place_keys, remote = excluded.remote, url = excluded.url, form_url = excluded.form_url, description = excluded.description,
        published_at = excluded.published_at, closed_at = null,
        has_vector = jobs.has_vector and (jobs.title, jobs.description) = (excluded.title, excluded.description)`, values);
    });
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

/** Open, and at a company that this user has turned on. `user` is a placeholder. */
const openTo = (user: string) => `jobs.closed_at is null and not exists (select 1 from sources_turned_off off where off.user_id = ${user} and off.source_id = jobs.source_id)`;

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

/** Open jobs that pass every filter, each with its place_rank and the score for this user. Without "offset 0", Postgres calculates every rank twice. */
function matchingJobs(userId: number, preferences: SearchPreferences, add: Add): string {
  const user = add(userId);
  const age = preferences.maxAgeDays ? `and jobs.published_at > now() - make_interval(days => ${add(preferences.maxAgeDays)})` : "";
  return `select * from (
    select jobs.*, sources.board, sources.company, own.score, own.scored_for, own.matched_skills, own.missing_skills, ${placeRank(preferences, add)} as place_rank
    from jobs join sources on sources.id = jobs.source_id left join job_scores own on own.job_id = jobs.id and own.user_id = ${user}
    where ${openTo(user)} and ${titleFilter(preferences, add)} ${preferences.remoteOnly ? "and jobs.remote" : ""} ${age} offset 0
  ) candidates where place_rank is not null`;
}

const jobColumns = (user: string, score = "score") => `id::int, board, company, title, location, remote, url, published_at as "publishedAt", ${score},
  coalesce(matched_skills, '{}') as "matchedSkills", coalesce(missing_skills, '{}') as "missingSkills",
  (select a.id::int from applications a where a.user_id = ${user} and a.job_id = found.id) as "applicationId", (select a.state from applications a where a.user_id = ${user} and a.job_id = found.id) as "applicationState"`;
/** Dates arrive as Date objects, but the contract sends text. */
const toText = <Row extends { publishedAt: unknown }>(row: Row) => ({ ...row, publishedAt: (row.publishedAt as Date | null)?.toISOString() ?? null });

export async function listJobs(userId: number, preferences: SearchPreferences, { page, search }: JobQuery, resume: string | null): Promise<{ total: number; unscored: number; jobs: Job[] }> {
  const { values, add } = parameters();
  const matching = matchingJobs(userId, preferences, add);
  const text = search ? `where title || ' ' || company ilike ${add(`%${search.replace(/[\\%_]/g, "\\$&")}%`)}` : "";
  const fingerprint = add(resume);
  const order = "place_rank, unscored, found.score desc nulls last, published_at desc nulls last, id";
  // Finding the matches is the slow part, so the page and the counts come from the same search. Without a match there is one row, with counts only.
  const rows = await query<Job & { total: number; unscored: number }>(`with matching as (${matching}),
      found as materialized (select *, scored_for is distinct from ${fingerprint} as unscored from matching ${text}),
      page as (select * from found order by ${order} limit ${JOBS_PER_PAGE} offset ${add((page - 1) * JOBS_PER_PAGE)})
    select counts.*, ${jobColumns(add(userId), "case when found.unscored then null else score end as score")}
    from (select count(*)::int as total, (count(*) filter (where unscored))::int as unscored from found) counts left join page found on true order by ${order.replace("unscored", "found.unscored")}`, values);
  const [{ total, unscored }] = rows;
  return { total, unscored, jobs: rows.filter(({ id }) => id !== null).map(({ total: _, unscored: __, ...job }) => toText(job)) };
}

export async function readJob(userId: number, id: number): Promise<JobDetail | undefined> {
  const rows = await query<JobDetail>(`select ${jobColumns("$2")}, description, closed_at is not null as closed
    from (select jobs.*, board, company, own.score, own.matched_skills, own.missing_skills from jobs join sources on sources.id = jobs.source_id
      left join job_scores own on own.job_id = jobs.id and own.user_id = $2 where jobs.id = $1) found`, [id, userId]);
  return rows.map(toText)[0];
}

export interface Candidate { id: number; company: string }

/** Matching jobs without an application of this user, best first. */
export async function findCandidates(userId: number, preferences: SearchPreferences, resume: string, minScore: number): Promise<Candidate[]> {
  const { values, add } = parameters();
  return query(`select id::int, company from (${matchingJobs(userId, preferences, add)}) found where scored_for = ${add(resume)} and score >= ${add(minScore)}
    and not exists (select 1 from applications a where a.user_id = ${add(userId)} and a.job_id = found.id) order by place_rank, score desc, published_at desc nulls last, id`, values);
}

/** Those of the given jobs that are open and have no application, in the given order. */
export const readCandidates = (userId: number, ids: number[]) => query<Candidate>(`select jobs.id::int, company from jobs join sources on sources.id = jobs.source_id
  where jobs.id = any($1) and closed_at is null and not exists (select 1 from applications a where a.user_id = $2 and a.job_id = jobs.id) order by array_position($1::bigint[], jobs.id)`, [ids, userId]);

export interface ApplicationJob { id: number; company: string; title: string; location: string; placeKeys: string[]; description: string; formUrl: string; closed: boolean }

export async function readApplicationJob(id: number): Promise<ApplicationJob | undefined> {
  return (await query<ApplicationJob>(`select jobs.id::int, company, title, location, place_keys as "placeKeys", description, form_url as "formUrl", closed_at is not null as closed
    from jobs join sources on sources.id = jobs.source_id where jobs.id = $1`, [id]))[0];
}

export interface UnscoredJob { id: number; title: string; description: string; hasVector: boolean }

export async function nextUnscored(userId: number, preferences: SearchPreferences, resume: string, limit: number): Promise<UnscoredJob[]> {
  const { values, add } = parameters();
  return query(`select id::int, title, description, has_vector as "hasVector" from (${matchingJobs(userId, preferences, add)}) matching
    where scored_for is distinct from ${add(resume)} order by place_rank, published_at desc nulls last limit ${add(limit)}`, values);
}

export async function markVectorsSaved(ids: number[]) {
  await query("update jobs set has_vector = true where id = any($1)", [ids]);
}

export interface JobScore { id: number; score: number; matched: string[]; missing: string[] }

export async function writeScores(userId: number, scores: JobScore[], resume: string) {
  await query(`insert into job_scores(user_id, job_id, score, matched_skills, missing_skills, scored_for) select $3, x.id, x.score, x.matched, x.missing, $2
    from jsonb_to_recordset($1::jsonb) x(id bigint, score real, matched text[], missing text[]) join jobs on jobs.id = x.id
    on conflict (user_id, job_id) do update set score = excluded.score, matched_skills = excluded.matched_skills, missing_skills = excluded.missing_skills, scored_for = excluded.scored_for`,
    [JSON.stringify(scores), resume, userId]);
}

export async function countBySource(userId: number, preferences: SearchPreferences): Promise<Map<number, { open: number; matching: number }>> {
  const { values, add } = parameters();
  const rows = await query<{ id: number; open: number; matching: number }>(`with matching as (${matchingJobs(userId, preferences, add)})
    select source_id::int id, count(*)::int open, (count(*) filter (where id in (select id from matching)))::int matching from jobs where closed_at is null group by source_id`, values);
  return new Map(rows.map(({ id, ...counts }) => [id, counts]));
}

/** Counts jobs with the wanted titles in every place, wherever it is. */
export async function countByPlace(userId: number, preferences: SearchPreferences): Promise<{ key: string; jobs: number }[]> {
  const { values, add } = parameters();
  return query(`select key, count(*)::int jobs from (
      select distinct jobs.id, place.key from jobs, unnest(place_keys) named(key),
        lateral (values (named.key), (split_part(named.key, '.', 1))) place(key)
      where ${openTo(add(userId))} and ${titleFilter(preferences, add)}
    ) named group by key order by jobs desc, key limit 100`, values);
}
