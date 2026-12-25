import type { FieldKind, Question } from "@jobpilot/contracts";
import { pool, query } from "../../database/postgres/connection.ts";

export interface NewQuestion {
  wording: string; scope: string; appliesTo: string; text: string; help: string; kind: FieldKind; options: string[]; multiple: boolean; maxLength: number; suggestion: string;
}
export interface SavedAnswer { id: number; text: string; answer: string[] }

/** Newest first, since the same question can be answered separately for different options. */
export const findAnswers = (wording: string, scope: string) =>
  query<SavedAnswer>("select id::int, text, answer from questions where wording = $1 and scope = $2 and answer is not null order by answered_at desc", [wording, scope]);

export const readAnswers = (ids: number[]) => query<SavedAnswer>("select id::int, text, answer from questions where id = any($1) and answer is not null", [ids]);

/** Records what an application is waiting for. Each question is stored once, however many applications need it. */
export async function linkQuestions(applicationId: number, questions: NewQuestion[]) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from application_questions where application_id = $1", [applicationId]);
    // In a fixed order, so that two workers saving the same questions cannot block each other.
    for (const q of questions.toSorted((a, b) => (a.wording < b.wording ? -1 : a.wording > b.wording ? 1 : 0))) {
      await client.query(`with question as (
          insert into questions(wording, scope, options, applies_to, text, help, kind, multiple, max_length, suggestion) values ($2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          on conflict (md5(wording), scope, md5(options::text), multiple, max_length) do update set suggestion = coalesce(nullif(questions.suggestion, ''), excluded.suggestion) returning id)
        insert into application_questions(application_id, question_id) select $1, id from question on conflict do nothing`,
        [applicationId, q.wording, q.scope, JSON.stringify(q.options), q.appliesTo, q.text, q.help, q.kind, q.multiple, q.maxLength, q.suggestion]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export const listQuestions = (id: number | null = null) => query<Question & { maxLength: number }>(`select q.id::int, q.text, q.help, q.kind, q.options, q.multiple, q.max_length as "maxLength", q.applies_to as "appliesTo", q.suggestion, q.answer,
    (select count(*)::int from application_questions link join applications a on a.id = link.application_id where link.question_id = q.id and a.state = 'needs_answers') as waiting
  from questions q where $1::bigint is null or q.id = $1 order by waiting desc, coalesce(q.answered_at, q.created_at) desc, q.id`, [id]);

export async function writeAnswer(id: number, answer: string[]): Promise<{ wording: string; scope: string } | undefined> {
  return (await query<{ wording: string; scope: string }>("update questions set answer = $2, answered_at = now() where id = $1 returning wording, scope", [id, JSON.stringify(answer)]))[0];
}

/** A question that applications still wait for goes back to being open. */
export async function removeAnswer(id: number) {
  await query("update questions set answer = null, answered_at = null where id = $1", [id]);
  await query(`delete from questions q where id = $1 and not exists (select 1 from application_questions link join applications a on a.id = link.application_id
    where link.question_id = q.id and a.state = 'needs_answers')`, [id]);
}
