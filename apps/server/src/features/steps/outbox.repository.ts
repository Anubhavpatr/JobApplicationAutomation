import type { StepKind } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import type { Topic } from "../../integrations/kafka/topics.ts";

/** Whoever hands out work holds this, so that the limits are counted by one at a time. Any fixed number. */
const WORK_LOCK = 7_240_612;
export const takeTurns = () => query("select pg_advisory_xact_lock($1)", [WORK_LOCK]);

/** Makes steps due, now or after a pause. Replaces an earlier record that was not sent. */
export async function enqueue(steps: number[], seconds = 0) {
  if (!steps.length) return;
  await query("delete from outbox where step_id = any($1) and published_at is null", [steps]);
  await query("insert into outbox(step_id, due_at) select id, now() + make_interval(secs => $2) from unnest($1::bigint[]) id", [steps, seconds]);
}

/** Companies where one of a user's applications is already being worked on. Only one at a time is, so a site never sees two at once. */
export const BUSY_COMPANIES = `select distinct a.user_id, lower(src.company) as company from applications a join jobs j on j.id = a.job_id join sources src on src.id = j.source_id
  where a.state in ('preparing', 'submitting') or a.id in (select application_id from steps where sent_at is not null)`;

export interface Due { outboxId: number; id: number; kind: StepKind; trace: string }

/**
 * Takes the next due steps of one topic. The user with the least work under way goes first, so nobody's long queue holds up the
 * others. An application that was started is finished before a new one starts, and nobody has more than `mostStarted` under way.
 */
export async function takeDue(topic: Topic, places: number, mostStarted: number): Promise<Due[]> {
  const taken: Due[] = [];
  while (taken.length < places) {
    const [next] = await query<Due>(TAKE, [topic, mostStarted]);
    if (!next) break;
    taken.push(next);
  }
  return taken;
}

const TAKE = `with running as materialized (select user_id, count(*) as steps from steps where sent_at is not null and topic = $1 group by user_id),
    started as materialized (select user_id, count(*) as applications from applications where state = 'preparing' group by user_id),
    busy as materialized (${BUSY_COMPANIES}),
    waiting as materialized (select distinct user_id from steps where status = 'waiting' and application_id is not null),
    next as (select o.id as outbox_id, s.id from outbox o join steps s on s.id = o.step_id left join accounts owner on owner.id = s.user_id
      left join applications a on a.id = s.application_id left join jobs j on j.id = a.job_id left join sources src on src.id = j.source_id
      left join running on running.user_id = s.user_id left join started on started.user_id = s.user_id
      where o.published_at is null and o.due_at <= now() and s.topic = $1 and s.sent_at is null and s.status in ('pending', 'retrying')
        and (owner.id is null or owner.state = 'active' or s.topic = 'background')
        and (a.state is distinct from 'queued' or (coalesce(started.applications, 0) < $2
          and not exists (select 1 from paused_users where user_id = s.user_id) and not exists (select 1 from waiting where user_id = s.user_id)
          and not exists (select 1 from busy where user_id = s.user_id and company = lower(src.company))))
      order by coalesce(running.steps, 0), a.state is not distinct from 'preparing' desc, o.id limit 1)
  update steps set sent_at = now() from next where steps.id = next.id returning next.outbox_id::int as "outboxId", steps.id::int, kind, trace`;

/** Places left for form work. Sending goes first: a place is kept for every approved application that could be sent now. */
export async function formPlacesLeft(workers: number): Promise<number> {
  const [{ used }] = await query<{ used: number }>(`with busy as materialized (${BUSY_COMPANIES})
    select ((select count(*) from steps where topic = 'forms' and sent_at is not null) + (select count(*) from applications where state = 'submitting')
      + (select count(*) from applications a join jobs j on j.id = a.job_id join sources src on src.id = j.source_id join accounts owner on owner.id = a.user_id
        where a.state = 'approved' and owner.state = 'active' and not exists (select 1 from paused_users where user_id = a.user_id)
          and not exists (select 1 from busy where user_id = a.user_id and company = lower(src.company))))::int as used`);
  return workers - used;
}

export async function countSent(topic: Topic): Promise<number> {
  return (await query<{ count: number }>("select count(*)::int from steps where topic = $1 and sent_at is not null", [topic]))[0].count;
}

export async function markPublished(sent: Due[]) {
  await inTransaction(async () => {
    await query("update outbox set published_at = now() where id = any($1)", [sent.map(({ outboxId }) => outboxId)]);
    // A quick worker may already be on it.
    await query("update steps set status = 'published' where id = any($1) and status = 'pending' and sent_at is not null", [sent.map(({ id }) => id)]);
  });
}

/** Kafka did not take them, so they stay due. */
export const giveBack = (steps: Due[]) => query("update steps set sent_at = null where id = any($1) and status in ('pending', 'retrying')", [steps.map(({ id }) => id)]);

/** For monitoring. */
export async function oldestDueSeconds(): Promise<number> {
  return (await query<{ seconds: number }>("select coalesce(extract(epoch from now() - min(due_at)), 0)::int as seconds from outbox where published_at is null and due_at <= now()"))[0].seconds;
}
