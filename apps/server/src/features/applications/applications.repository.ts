import type { Answer, Application, ApplicationDetail, ApplicationQuery, ApplicationState, FormField, Resume } from "@jobpilot/contracts";
import { APPLICATIONS_PER_PAGE } from "@jobpilot/contracts";
import { pool, query } from "../../database/postgres/connection.ts";
import { statesBefore } from "./applications.rules.ts";

const MOST_ATTEMPTS = 3;

export async function countByCompany(): Promise<Map<string, number>> {
  const rows = await query<{ company: string; count: number }>(`select lower(s.company) company, count(*)::int from applications a join jobs j on j.id = a.job_id join sources s on s.id = j.source_id
    where a.state <> 'skipped' group by 1`);
  return new Map(rows.map(({ company, count }) => [company, count]));
}

/** Returns how many were added. A job that already has an application is left alone. */
export async function addApplications(jobIds: number[]): Promise<number> {
  return (await query(`with added as (insert into applications(job_id) select id from unnest($1::bigint[]) with ordinality job(id, position) order by position on conflict do nothing returning id)
    insert into application_events(application_id, message) select id, 'Queued' from added returning id`, [jobIds])).length;
}

/**
 * Takes the next application for one worker. A company's applications are prepared one at a time. The lock makes workers
 * take turns, so each sees what the one before it took.
 */
export async function claimNext(): Promise<number | undefined> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("lock table work in share row exclusive mode");
    const { rows } = await client.query<{ id: number }>(CLAIM);
    await client.query("commit");
    return rows[0]?.id;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

const CLAIM = `update applications set state = 'preparing', note = null, attempts = attempts + 1, updated_at = now() where id = (
      select a.id from applications a join jobs j on j.id = a.job_id join sources s on s.id = j.source_id
      where a.state = 'queued' and not exists (select 1 from applications busy join jobs bj on bj.id = busy.job_id join sources bs on bs.id = bj.source_id
        where busy.state in ('preparing', 'submitting') and lower(bs.company) = lower(s.company))
      order by a.id limit 1 for update of a skip locked) returning id::int`;

/** After a crash: nothing was sent while preparing, so it can start again. One that keeps failing is not tried forever. */
export async function recoverPreparing() {
  await query(`with recovered as (
      update applications set state = case when attempts >= ${MOST_ATTEMPTS} then 'failed' else 'queued' end, updated_at = now(),
        note = case when attempts >= ${MOST_ATTEMPTS} then 'JobPilot stopped several times while preparing this.' end
      where state = 'preparing' returning id)
    insert into application_events(application_id, message) select id, 'Preparation was interrupted' from recovered`);
}

/** Changes the state only if that is allowed from the current one. Returns whether it happened. */
export async function moveTo(id: number, state: ApplicationState, message: string, note: string | null = null): Promise<boolean> {
  return (await query(`with moved as (update applications set state = $2, note = $4, attempts = case when $2 in ('needs_answers', 'ready', 'failed') then 0 else attempts end, updated_at = now()
      where id = $1 and state = any($5) returning id)
    insert into application_events(application_id, message) select id, $3 from moved returning id`, [id, state, message, note, statesBefore(state)])).length > 0;
}

/** Queues every application that waited for an answer and now has them all. */
export async function releaseAnswered() {
  return (await query(`with released as (update applications a set state = 'queued', note = null, updated_at = now() where state = 'needs_answers' and not exists (
      select 1 from application_questions link join questions q on q.id = link.question_id where link.application_id = a.id and q.answer is null) returning id)
    insert into application_events(application_id, message) select id, 'All questions are answered, so it continues' from released returning id`)).length;
}

export interface StoredDocuments { resume: Resume | null; resumeNotes: string[]; coverLetter: string; letterProblems: string[]; documentsFor: string | null }

export async function readForPreparing(id: number): Promise<(StoredDocuments & { jobId: number }) | undefined> {
  return (await query<StoredDocuments & { jobId: number }>(`select job_id::int as "jobId", resume, resume_notes as "resumeNotes", cover_letter as "coverLetter", letter_problems as "letterProblems",
    documents_for as "documentsFor" from applications where id = $1`, [id]))[0];
}

export async function writeDocuments(id: number, documents: StoredDocuments) {
  await query("update applications set resume = $2, resume_notes = $3, cover_letter = $4, letter_problems = $5, documents_for = $6 where id = $1",
    [id, JSON.stringify(documents.resume), JSON.stringify(documents.resumeNotes), documents.coverLetter, JSON.stringify(documents.letterProblems), documents.documentsFor]);
}

export async function writeForm(id: number, form: { fields: FormField[]; answers: Answer[]; problems: string[]; hasScreenshot: boolean }) {
  await query("update applications set fields = $2, answers = $3, form_problems = $4, has_screenshot = $5 where id = $1",
    [id, JSON.stringify(form.fields), JSON.stringify(form.answers), JSON.stringify(form.problems), form.hasScreenshot]);
}

const COLUMNS = `a.id::int, a.state, a.note, s.company, j.title, j.location, j.score, a.updated_at as "updatedAt", (select count(*)::int from application_questions link
  join questions q on q.id = link.question_id where link.application_id = a.id and a.state = 'needs_answers' and q.answer is null) as "openQuestions"`;
const FROM = "from applications a join jobs j on j.id = a.job_id join sources s on s.id = j.source_id";
const toText = <Row extends { updatedAt: unknown }>(row: Row) => ({ ...row, updatedAt: (row.updatedAt as Date).toISOString() });

export async function listApplications({ page, state }: ApplicationQuery): Promise<{ total: number; applications: Application[] }> {
  const [{ total }] = await query<{ total: number }>("select count(*)::int total from applications where $1::text is null or state = $1", [state ?? null]);
  const rows = await query<Application>(`select ${COLUMNS} ${FROM} where $1::text is null or a.state = $1 order by a.updated_at desc, a.id desc limit ${APPLICATIONS_PER_PAGE} offset $2`, [state ?? null, (page - 1) * APPLICATIONS_PER_PAGE]);
  return { total, applications: rows.map(toText) };
}

export async function readApplication(id: number): Promise<ApplicationDetail | undefined> {
  const [row] = await query<ApplicationDetail>(`select ${COLUMNS}, j.url, j.id::int as "jobId", j.missing_skills as "missingSkills", a.resume_notes as "resumeNotes", a.cover_letter as "coverLetter",
    a.letter_problems as "letterProblems", a.fields, a.answers, a.form_problems as "formProblems", a.documents_for is not null as "hasDocuments", a.has_screenshot as "hasScreenshot",
    (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'message', message) order by id desc), '[]') from application_events where application_id = a.id) as events ${FROM} where a.id = $1`, [id]);
  return row && toText(row);
}

export const countStates = () => query<{ state: ApplicationState; count: number }>("select state, count(*)::int from applications group by state");
export const readPaused = async () => (await query<{ paused: boolean }>("select paused from work"))[0].paused;
export const writePaused = (paused: boolean) => query("update work set paused = $1", [paused]);
