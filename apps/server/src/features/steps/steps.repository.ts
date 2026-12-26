import type { FailedStep, FailedStepList, Step, StepKind, StepStatus } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import type { Topic } from "../../integrations/kafka/topics.ts";

export interface AddedStep { userId: number | null; applicationId: number | null; kind: StepKind; topic: Topic; input: unknown; trace: string }

export async function addSteps(steps: AddedStep[]): Promise<number[]> {
  return (await query<{ id: number }>(`insert into steps(user_id, application_id, kind, topic, input, trace)
    select "userId", "applicationId", kind, topic, input, trace from jsonb_to_recordset($1) as step("userId" bigint, "applicationId" bigint, kind text, topic text, input jsonb, trace text)
    returning id::int`, [JSON.stringify(steps)])).map(({ id }) => id);
}

export interface ClaimedStep { id: number; claim: string; kind: StepKind; userId: number; applicationId: number | null; attempts: number; trace: string; input: unknown }
const CLAIMED = `id::int, claim, kind, user_id::int as "userId", application_id::int as "applicationId", attempts, trace, input`;

/** Gives the step to one worker, once. A message that arrives twice, or for a step that has ended, gets nothing. */
export async function claim(id: number, claimId: string, seconds: number): Promise<ClaimedStep | undefined> {
  return (await query<ClaimedStep>(`update steps set status = 'processing', claim = $2, claimed_until = now() + make_interval(secs => $3), attempts = attempts + 1, started_at = now(), reason = null
    where id = $1 and sent_at is not null and status in ('pending', 'published', 'retrying') returning ${CLAIMED}`, [id, claimId, seconds]))[0];
}

export const extendClaims = (claims: string[], seconds: number) =>
  query("update steps set claimed_until = now() + make_interval(secs => $2) where claim = any($1) and status = 'processing'", [claims, seconds]);

// Only the worker that holds the claim can end a step. Each of these returns whether it still did.
type Held = Pick<ClaimedStep, "id" | "claim">;
const end = async ({ id, claim }: Held, change: string, ...values: unknown[]) =>
  (await query(`update steps set claim = null, claimed_until = null, sent_at = null, ${change} where id = $1 and claim = $2 and status = 'processing' returning id`, [id, claim, ...values])).length > 0;

export const finish = (step: Held, result: unknown) =>
  end(step, "status = 'done', finished_at = now(), input = null, reason = null, error = null, result = $3", result === undefined ? null : JSON.stringify(result));
export const markRetrying = (step: Held, reason: string, error: string) => end(step, "status = 'retrying', reason = $3, error = $4", reason, error);
export const markFailed = (step: Held, reason: string, error: string) => end(step, "status = 'failed', finished_at = now(), reason = $3, error = $4", reason, error);
export const markWaiting = (step: Held, reason: string, error: string, seconds: number) =>
  end(step, "status = 'waiting', attempts = attempts - 1, reason = $3, error = $4, run_at = now() + make_interval(secs => $5)", reason, error, seconds);
/** Stopped on purpose, so this attempt does not count. */
export const release = (step: Held) => end(step, "status = 'retrying', attempts = attempts - 1");

/** Ends the waiting of steps whose time has come, or of one user, or of everyone if something changed for all. */
export async function endWaiting(which: "due" | { user: number | null }): Promise<number[]> {
  const user = which === "due" ? null : which.user;
  return (await query<{ id: number }>("update steps set status = 'pending' where status = 'waiting' and (not $1 or run_at <= now()) and ($2::bigint is null or user_id = $2) returning id::int", [which === "due", user]))
    .map(({ id }) => id);
}

/** Steps whose worker stopped without a word. */
export const readExpired = () => query<ClaimedStep>(`select ${CLAIMED} from steps where status = 'processing' and claimed_until < now() for update skip locked`);

/** Steps that were handed to Kafka, but no worker came. */
export async function takeBackLost(seconds: number): Promise<number[]> {
  return (await query<{ id: number }>("update steps set sent_at = null, status = case when status = 'published' then 'pending' else status end where status in ('pending', 'published', 'retrying') and sent_at < now() - make_interval(secs => $1) returning id::int", [seconds]))
    .map(({ id }) => id);
}

/** Starts a failed step again from the beginning. For an application, that is the last one. */
export async function restart(where: { id: number } | { applicationId: number }): Promise<number | undefined> {
  const [column, value] = "id" in where ? ["id", where.id] : ["application_id", where.applicationId];
  return (await query<{ id: number }>(`update steps set status = 'pending', attempts = 0, reason = null, finished_at = null
    where id = (select id from steps where ${column} = $1 and status = 'failed' order by id desc limit 1) returning id::int`, [value]))[0]?.id;
}

export async function readStep(userId: number, id: number): Promise<Step | undefined> {
  return (await query<Step>("select id::int, kind, status, reason, result from steps where user_id = $1 and id = $2 and application_id is null", [userId, id]))[0];
}

export async function readFailed(id: number) {
  return (await query<{ userId: number | null; applicationId: number | null }>(`select user_id::int as "userId", application_id::int as "applicationId" from steps where id = $1 and status = 'failed'`, [id]))[0];
}

export async function listFailed(most: number): Promise<FailedStepList> {
  const [{ total }] = await query<{ total: number }>("select count(*)::int as total from steps where status = 'failed'");
  const steps = await query<Omit<FailedStep, "failedAt"> & { failedAt: Date }>(`select s.id::int, kind, a.name as account, attempts, error, case when kind = 'send_email' then reason end as reason, trace, finished_at as "failedAt" from steps s left join accounts a on a.id = s.user_id
    where status = 'failed' order by finished_at desc limit $1`, [most]);
  return { total, steps: steps.map((step) => ({ ...step, failedAt: step.failedAt.toISOString() })) };
}

/** Why this user's applications wait, if they do. */
export async function readWaitingReason(userId: number): Promise<string | null> {
  return (await query<{ reason: string }>("select reason from steps where user_id = $1 and status = 'waiting' and application_id is not null order by run_at desc limit 1", [userId]))[0]?.reason ?? null;
}

/** What was made for a screen is personal and of no use later. Work that still waits, for example for a payment, stays (PLAN-6). The rest is kept for a while, to look into problems. */
export async function forgetOld() {
  await query("delete from steps where application_id is null and topic <> 'background' and status in ('done', 'failed') and finished_at < now() - interval '1 day'");
  await query("delete from steps where status = 'done' and finished_at < now() - interval '30 days'");
  await query("delete from outbox where published_at < now() - interval '1 day'");
}

export const countSteps = () => query<{ kind: StepKind; status: StepStatus; count: number }>("select kind, status, count(*)::int from steps where status <> 'done' group by kind, status");
