import type { AnswerVersion } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

/** What the help is for: a question, or one field of an application. */
export type About = { questionId: number } | { applicationId: number; key: string };
const ids = (about: About) => ("questionId" in about ? [about.questionId, null, null] : [null, about.applicationId, about.key]);
const IS_ABOUT = "user_id = $1 and question_id is not distinct from $2 and application_id is not distinct from $3 and field_key is not distinct from $4";

export async function listVersions(userId: number, about: About): Promise<AnswerVersion[]> {
  const rows = await query<Omit<AnswerVersion, "at"> & { at: Date }>(`select id::int, answer as values, evidence, missing, problems, provider, model, switched, change, wish, at from answer_versions where ${IS_ABOUT} order by id desc limit 20`, [userId, ...ids(about)]);
  return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
}

export async function addVersion(userId: number, about: About, version: Omit<AnswerVersion, "id" | "at">) {
  await query(`insert into answer_versions(user_id, question_id, application_id, field_key, answer, evidence, missing, problems, provider, model, switched, change, wish)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [userId, ...ids(about), JSON.stringify(version.values), version.evidence, version.missing, JSON.stringify(version.problems), version.provider, version.model, version.switched, version.change, version.wish]);
}

export const removeVersions = (userId: number, about: About) => query(`delete from answer_versions where ${IS_ABOUT}`, [userId, ...ids(about)]);
export const forgetOld = () => query("delete from answer_versions where at < now() - interval '1 day'");

/** The questions of these that have no suggestion yet and none on its way. */
export const withoutHelp = async (userId: number, questionIds: number[]) => (await query<{ id: number }>(`select id::int from unnest($2::bigint[]) id
  where not exists (select 1 from answer_versions where user_id = $1 and question_id = id)
    and not exists (select 1 from steps where user_id = $1 and kind = 'suggest_answers' and status not in ('done', 'failed') and (input ->> 'question')::bigint = id)`, [userId, questionIds])).map(({ id }) => id);
