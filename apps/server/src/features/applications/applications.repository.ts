import type { Answer, Application, ApplicationDetail, ApplicationQuery, ApplicationState, FormField, Resume } from "@jobpilot/contracts";
import type { JobPage } from "../../integrations/job-boards/registry.ts";
import { APPLICATIONS_PER_PAGE } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { BUSY_COMPANIES, takeTurns } from "../steps/outbox.repository.ts";
import { statesBefore } from "./applications.rules.ts";

export async function countByCompany(userId: number): Promise<Map<string, number>> {
  const rows = await query<{ company: string; count: number }>(`select lower(s.company) company, count(*)::int from applications a join jobs j on j.id = a.job_id join sources s on s.id = j.source_id
    where a.user_id = $1 and a.state <> 'skipped' group by 1`, [userId]);
  return new Map(rows.map(({ company, count }) => [company, count]));
}

/** Returns those that were added. A job that already has an application of this user is left alone. Also keeps which titles and places led to it. */
export async function addApplications(userId: number, jobIds: number[], searchUsed: object): Promise<number[]> {
  return (await query<{ id: number }>(`with added as (insert into applications(user_id, job_id, search_used) select $2, id, $3 from unnest($1::bigint[]) with ordinality job(id, position) order by position on conflict do nothing returning id)
    insert into application_events(application_id, message) select id, 'Queued' from added order by id returning application_id::int as id`, [jobIds, userId, JSON.stringify(searchUsed)])).map(({ id }) => id);
}

export interface Claimed { id: number; userId: number }

/**
 * Takes the next approved application to send. The user with the least being sent goes first. Together with the form steps
 * under way, never more than `workers` at once. Workers take turns, so each sees what the one before it took.
 */
export async function claimNext(workers: number): Promise<Claimed | undefined> {
  return inTransaction(async () => {
    await takeTurns();
    return (await query<Claimed>(CLAIM, [workers]))[0];
  });
}

const CLAIM = `with busy as materialized (${BUSY_COMPANIES})
  update applications set state = 'submitting', note = null, attempts = attempts + 1, updated_at = now() where id = (
    select a.id from applications a join jobs j on j.id = a.job_id join sources s on s.id = j.source_id
    where a.state = 'approved' and exists (select 1 from accounts where id = a.user_id and state = 'active')
      and not exists (select 1 from paused_users where user_id = a.user_id) and not exists (select 1 from busy where user_id = a.user_id and company = lower(s.company))
      and (select count(*) from applications where state = 'submitting') + (select count(*) from steps where topic = 'forms' and sent_at is not null) < $1
    order by (select count(*) from applications running where running.user_id = a.user_id and running.state = 'submitting'), a.id
    limit 1 for update of a skip locked) returning id::int, user_id::int as "userId"`;

/** A step of its preparation begins. Returns false if it was skipped in the meantime. */
export async function startWork(id: number): Promise<boolean> {
  return (await query("update applications set state = 'preparing', note = null, updated_at = now() where id = $1 and state in ('queued', 'preparing') returning id", [id])).length > 0;
}

/** After a crash while submitting: only if Submit was certainly not pressed may it be sent. */
export async function recoverSubmitting() {
  await query(`with recovered as (
      update applications set state = case when submit_pressed_at is null then 'approved' else 'check_result' end, updated_at = now(),
        note = case when submit_pressed_at is not null then 'JobPilot stopped after Submit was pressed. Check your email or the company''s site.' end
      where state = 'submitting' returning id)
    insert into application_events(application_id, message) select id, 'Submitting was interrupted' from recovered`);
}

/** Must succeed before Submit is pressed. It can do so only once for each application, ever, and not for a disabled account. */
export async function recordSubmitPressed(id: number): Promise<boolean> {
  return (await query(`with pressed as (update applications set submit_pressed_at = now() where id = $1 and state = 'submitting' and submit_pressed_at is null
      and exists (select 1 from accounts where id = user_id and state = 'active') returning id)
    insert into application_events(application_id, message) select id, 'Submit pressed' from pressed returning id`, [id])).length > 0;
}

// The dashboard gets times in milliseconds, but Postgres is more precise.
const IS_REVIEWED = "user_id = $3 and id = $1 and state = 'ready' and date_trunc('milliseconds', updated_at) = $2";

export async function approve(userId: number, id: number, updatedAt: string): Promise<boolean> {
  return (await query(`with approved as (update applications set state = 'approved', note = null, review_note = null, updated_at = now() where ${IS_REVIEWED} returning id)
    insert into application_events(application_id, message) select id, 'You approved it' from approved returning id`, [id, updatedAt, userId])).length > 0;
}

interface Edit { answers?: Answer[]; letter?: { text: string; send: boolean; changed: boolean } }

/** Saves an edit and fills the form in again. All other answers and the documents stay as they were reviewed. */
export async function prepareAgain(userId: number, id: number, updatedAt: string, { answers, letter }: Edit, message: string): Promise<boolean> {
  return (await query(`with edited as (update applications set state = 'queued', note = null, keep_answers = true, updated_at = now(), answers = coalesce($4, answers),
        cover_letter = coalesce($5, cover_letter), send_letter = coalesce($6, send_letter), documents_printed = documents_printed and not coalesce($7, false), letter_problems = case when $7 then '[]' else letter_problems end
      where ${IS_REVIEWED} returning id)
    insert into application_events(application_id, message) select id, $8 from edited returning id`,
    [id, updatedAt, userId, answers ? JSON.stringify(answers) : null, letter?.text ?? null, letter?.send ?? null, letter?.changed ?? null, message])).length > 0;
}

/** The form is not the one that was approved. It is prepared again, which ends in review or with a new question. */
export async function returnChanged(id: number, reason: string): Promise<boolean> {
  return (await query(`with changed as (update applications set state = 'queued', note = null, review_note = $2, keep_answers = true, updated_at = now() where id = $1 and state = 'submitting' and submit_pressed_at is null returning id)
    insert into application_events(application_id, message) select id, $2 from changed returning id`, [id, reason])).length > 0;
}

// Workers change an application they have claimed, so they know that it exists and whose it is.

/** Changes the state only if that is allowed from the current one. Returns whether it happened. */
export async function moveTo(id: number, state: ApplicationState, message: string, note: string | null = null): Promise<boolean> {
  return (await query(`with moved as (update applications set state = $2, note = $4, attempts = case when $2 in ('needs_answers', 'ready', 'failed') then 0 else attempts end, updated_at = now()
      where id = $1 and state = any($5) returning id)
    insert into application_events(application_id, message) select id, $3 from moved returning id`, [id, state, message, note, statesBefore(state)])).length > 0;
}

export const addEvent = (id: number, message: string) => query("insert into application_events(application_id, message) values ($1, $2)", [id, message]);

/** Keeps the reason it came back to review, if there is one. */
export async function markReady(id: number) {
  await query(`with ready as (update applications set state = 'ready', note = review_note, attempts = 0, keep_answers = false, updated_at = now() where id = $1 and state = 'preparing' returning id)
    insert into application_events(application_id, message) select id, 'Ready for review' from ready`, [id]);
}

export async function releaseAnswered(userId: number | null) {
  return query<{ id: number; userId: number }>(`with released as (update applications a set state = 'queued', note = null, updated_at = now() where state = 'needs_answers' and ($1::bigint is null or user_id = $1) and not exists (
      select 1 from application_questions link join questions q on q.id = link.question_id where link.application_id = a.id and q.answer is null) returning id, user_id)
    insert into application_events(application_id, message) select id, 'All questions are answered, so it continues' from released returning application_id::int as id, (select user_id::int from released where id = application_id) as "userId"`, [userId]);
}

export interface ForPreparing extends StoredDocuments { jobId: number; userId: number; resumeVersionId: number | null; sendLetter: boolean; documentsPrinted: boolean; keepAnswers: boolean; fields: FormField[]; answers: Answer[] }
export interface StoredDocuments { resume: Resume | null; resumeNotes: string[]; coverLetter: string; letterProblems: string[]; documentsFor: string | null }

export async function readForPreparing(id: number): Promise<ForPreparing | undefined> {
  return (await query<ForPreparing>(`select job_id::int as "jobId", user_id::int as "userId", resume_version_id::int as "resumeVersionId", resume, resume_notes as "resumeNotes", cover_letter as "coverLetter", letter_problems as "letterProblems",
    documents_for as "documentsFor", send_letter as "sendLetter", documents_printed as "documentsPrinted", keep_answers as "keepAnswers", fields, answers from applications where id = $1`, [id]))[0];
}

export const writeResumeVersion = (id: number, versionId: number) => query("update applications set resume_version_id = $2 where id = $1", [id, versionId]);

export async function writeDocuments(id: number, documents: StoredDocuments) {
  await query("update applications set resume = $2, resume_notes = $3, cover_letter = $4, letter_problems = $5, documents_for = $6, documents_printed = false where id = $1",
    [id, JSON.stringify(documents.resume), JSON.stringify(documents.resumeNotes), documents.coverLetter, JSON.stringify(documents.letterProblems), documents.documentsFor]);
}

export const markPrinted = (id: number) => query("update applications set documents_printed = true where id = $1", [id]);
export const writeFields = (id: number, fields: FormField[]) => query("update applications set fields = $2 where id = $1", [id, JSON.stringify(fields)]);

export async function writeForm(id: number, form: { fields: FormField[]; answers: Answer[]; problems: string[]; hasScreenshot: boolean }) {
  await query("update applications set fields = $2, answers = $3, form_problems = $4, has_screenshot = $5 where id = $1",
    [id, JSON.stringify(form.fields), JSON.stringify(form.answers), JSON.stringify(form.problems), form.hasScreenshot]);
}

const COLUMNS = `a.id::int, a.state, a.note, s.company, j.title, j.location, own.score, a.updated_at as "updatedAt", (select count(*)::int from application_questions link
  join questions q on q.id = link.question_id where link.application_id = a.id and a.state = 'needs_answers' and q.answer is null) as "openQuestions"`;
const FROM = "from applications a join jobs j on j.id = a.job_id join sources s on s.id = j.source_id left join job_scores own on own.user_id = a.user_id and own.job_id = a.job_id";
const toText = <Row extends { updatedAt: unknown }>(row: Row) => ({ ...row, updatedAt: (row.updatedAt as Date).toISOString() });

export async function listApplications(userId: number, { page, state }: ApplicationQuery): Promise<{ total: number; applications: Application[] }> {
  const [{ total }] = await query<{ total: number }>("select count(*)::int total from applications where user_id = $2 and ($1::text is null or state = $1)", [state ?? null, userId]);
  const rows = await query<Application>(`select ${COLUMNS} ${FROM} where a.user_id = $3 and ($1::text is null or a.state = $1) order by a.updated_at desc, a.id desc limit ${APPLICATIONS_PER_PAGE} offset $2`, [state ?? null, (page - 1) * APPLICATIONS_PER_PAGE, userId]);
  return { total, applications: rows.map(toText) };
}

/** Finds the application for a page by the job it shows, or by the exact address of its form. */
export async function findByPage(userId: number, url: string, job?: JobPage): Promise<Application | undefined> {
  const [row] = await query<Application>(`select ${COLUMNS} ${FROM} where a.user_id = $5 and (j.form_url = $1 or (s.board = $2 and lower(s.company_id) = lower($3) and j.external_id = $4)) limit 1`,
    [url, job?.board ?? null, job?.companyId ?? null, job?.jobId ?? null, userId]);
  return row && toText(row);
}

export async function readApplication(userId: number, id: number): Promise<Omit<ApplicationDetail, "noHelpFor"> | undefined> {
  const [row] = await query<Omit<ApplicationDetail, "noHelpFor">>(`select ${COLUMNS}, j.url, j.form_url as "formUrl", j.id::int as "jobId", coalesce(own.missing_skills, '{}') as "missingSkills", a.resume_notes as "resumeNotes", a.cover_letter as "coverLetter", a.send_letter as "sendLetter",
    a.letter_problems as "letterProblems", a.fields, a.answers, a.form_problems as "formProblems", a.documents_for is not null and a.documents_printed as "hasDocuments", a.has_screenshot as "hasScreenshot",
    jsonb_build_object('resumeSavedAt', (select created_at from resume_versions where id = a.resume_version_id), 'titles', coalesce(a.search_used -> 'titles', '[]'),
      'places', coalesce((select jsonb_agg(place ->> 'label') from jsonb_array_elements(a.search_used -> 'places') place), '[]')) as "madeFrom",
    (select coalesce(jsonb_agg(made), '[]') from (select distinct on (purpose) purpose, provider, model, switched from ai_use where application_id = a.id and outcome = 'ok' and purpose <> 'same question' order by purpose, id desc) made) as "madeBy",
    (select coalesce(jsonb_agg(distinct what), '[]') from ai_use, unnest(suspicious) what where application_id = a.id) as suspicious,
    (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'message', message) order by id desc), '[]') from application_events where application_id = a.id) as events ${FROM} where a.user_id = $2 and a.id = $1`, [id, userId]);
  return row && toText(row);
}

export const countStates = (userId: number) => query<{ state: ApplicationState; count: number }>("select state, count(*)::int from applications where user_id = $1 group by state", [userId]);
/** Of everyone. Paused and disabled users do not count as waiting. */
export async function readWaiting(): Promise<{ states: Map<string, number>; oldestSeconds: number }> {
  const states = await query<{ state: string; count: number }>("select state, count(*)::int from applications group by state");
  const [{ seconds }] = await query<{ seconds: number }>(`select coalesce(extract(epoch from now() - min(updated_at)), 0)::int as seconds from applications a where state in ('queued', 'approved')
    and exists (select 1 from accounts where id = a.user_id and state = 'active') and not exists (select 1 from paused_users where user_id = a.user_id)`);
  return { states: new Map(states.map(({ state, count }) => [state, count])), oldestSeconds: seconds };
}

export const readPaused = async (userId: number) => (await query("select 1 from paused_users where user_id = $1", [userId])).length > 0;
export const writePaused = (userId: number, paused: boolean) =>
  query(paused ? "insert into paused_users(user_id) values ($1) on conflict do nothing" : "delete from paused_users where user_id = $1", [userId]);

export const listStates = (userId: number) => query<{ id: number; state: string }>("select id::int, state from applications where user_id = $1", [userId]);
