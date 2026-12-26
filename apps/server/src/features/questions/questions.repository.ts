import type { FieldKind, Question } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";

export interface NewQuestion {
  wording: string; scope: string; appliesTo: string; text: string; help: string; kind: FieldKind; options: string[]; multiple: boolean; maxLength: number; suggestion: string;
}
/** `jobId` is one job that asks it, if the answer is about that company. */
export interface StoredQuestion extends Omit<Question, "helpAllowed"> { maxLength: number; jobId: number | null }
export interface SavedAnswer { id: number; text: string; answer: string[] }

/** Newest first, since the same question can be answered separately for different options. */
export const findAnswers = (userId: number, wording: string, scope: string) =>
  query<SavedAnswer>("select id::int, text, answer from questions where user_id = $3 and wording = $1 and scope = $2 and answer is not null order by answered_at desc", [wording, scope, userId]);

export const readAnswers = (userId: number, ids: number[]) => query<SavedAnswer>("select id::int, text, answer from questions where user_id = $2 and id = any($1) and answer is not null", [ids, userId]);

/** Records what an application is waiting for. Each question is stored once, however many applications need it. */
export async function linkQuestions(userId: number, applicationId: number, questions: NewQuestion[]) {
  await inTransaction(async () => {
    await query("delete from application_questions where user_id = $1 and application_id = $2", [userId, applicationId]);
    // In a fixed order, so that two workers saving the same questions cannot block each other.
    for (const q of questions.toSorted((a, b) => (a.wording < b.wording ? -1 : a.wording > b.wording ? 1 : 0))) {
      await query(`with question as (
          insert into questions(user_id, wording, scope, options, applies_to, text, help, kind, multiple, max_length, suggestion) values ($12, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          on conflict (user_id, md5(wording), scope, md5(options::text), multiple, max_length) do update set suggestion = coalesce(nullif(questions.suggestion, ''), excluded.suggestion) returning id)
        insert into application_questions(user_id, application_id, question_id) select $12, $1, id from question on conflict do nothing`,
        [applicationId, q.wording, q.scope, JSON.stringify(q.options), q.appliesTo, q.text, q.help, q.kind, q.multiple, q.maxLength, q.suggestion, userId]);
    }
  });
}

export const listQuestions = (userId: number, id: number | null = null) => query<StoredQuestion>(`select q.id::int, q.text, q.help, q.kind, q.options, q.multiple, q.max_length as "maxLength", q.applies_to as "appliesTo", q.suggestion, q.answer,
    (select count(*)::int from application_questions link join applications a on a.id = link.application_id where link.question_id = q.id and a.state = 'needs_answers') as waiting,
    case when q.scope like 'company:%' then (select a.job_id::int from application_questions link join applications a on a.id = link.application_id where link.question_id = q.id order by a.id desc limit 1) end as "jobId"
  from questions q where q.user_id = $2 and ($1::bigint is null or q.id = $1) order by waiting desc, coalesce(q.answered_at, q.created_at) desc, q.id`, [id, userId]);

export async function writeAnswer(userId: number, id: number, answer: string[]): Promise<{ wording: string; scope: string } | undefined> {
  return (await query<{ wording: string; scope: string }>("update questions set answer = $2, answered_at = now() where user_id = $3 and id = $1 returning wording, scope", [id, JSON.stringify(answer), userId]))[0];
}

/** A question that applications still wait for goes back to being open. */
export async function removeAnswer(userId: number, id: number) {
  await query("update questions set answer = null, answered_at = null where user_id = $2 and id = $1", [id, userId]);
  await query(`delete from questions q where user_id = $2 and id = $1 and not exists (select 1 from application_questions link join applications a on a.id = link.application_id
    where link.question_id = q.id and a.state = 'needs_answers')`, [id, userId]);
}

/** All answered questions, for storing their vectors again. */
export const listAnswered = (after: number, limit: number) => query<{ id: number; userId: number; wording: string; scope: string }>(
  `select id::int, user_id::int as "userId", wording, scope from questions where answer is not null and id > $1 order by id limit $2`, [after, limit]);
export const countAnswered = async () => (await query<{ count: number }>("select count(*)::int from questions where answer is not null"))[0].count;
