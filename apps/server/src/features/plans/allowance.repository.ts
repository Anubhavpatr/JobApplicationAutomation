import { query } from "../../database/postgres/connection.ts";
import type { Period } from "./allowance.rules.ts";

const PERIOD = `id::int, kind, starts_at as "startsAt", ends_at as "endsAt", allowance::float8, used::float8`;
const IS_OPEN = "starts_at <= now() and (ends_at is null or ends_at > now())";

export const readPeriods = (userId: number) => query<Period>(`select ${PERIOD} from allowance_periods where user_id = $1 and ${IS_OPEN}`, [userId]);
/** Nobody else can spend from them until this transaction ends. In a fixed order, so that two cannot block each other. */
export const lockPeriods = (userId: number) => query<Period>(`select ${PERIOD} from allowance_periods where user_id = $1 and ${IS_OPEN} order by id for update`, [userId]);
/** Read after locking, in a statement of its own, because only then it sees what the one before has set aside. */
export async function readReserved(periods: number[]): Promise<Map<number, number>> {
  const rows = await query<{ id: number; reserved: number }>("select period_id::int as id, sum(amount)::float8 as reserved from allowance_reservations where period_id = any($1) and expires_at > now() group by period_id", [periods]);
  return new Map(rows.map(({ id, reserved }) => [id, reserved]));
}

export const addReservation = async (period: number, amount: number, seconds: number) =>
  (await query<{ id: number }>("insert into allowance_reservations(period_id, amount, expires_at) values ($1, $2, now() + make_interval(secs => $3)) returning id::int", [period, amount, seconds]))[0].id;

/** Counts the real cost and releases the rest. Gives the period as it is afterwards. */
export async function settle(period: number, reservation: number, cost: number): Promise<Period | undefined> {
  const [settled] = await query<Period>(`update allowance_periods set used = used + $2 where id = $1 returning ${PERIOD}`, [period, cost]);
  await query("delete from allowance_reservations where id = $1", [reservation]);
  return settled;
}
export const forgetReservations = () => query("delete from allowance_reservations where expires_at < now()");

/** Once per account, whatever happens to its size later. */
export const startTrial = (userId: number, allowance: number) =>
  query("insert into allowance_periods(user_id, kind, allowance) select $1, 'trial', $2 where not exists (select 1 from allowance_periods where user_id = $1 and kind = 'trial') on conflict do nothing", [userId, allowance]);

/** A given plan has nobody who pays each month, so the next month starts when it is needed. */
export const startGivenMonth = (userId: number) => query(`insert into allowance_periods(user_id, kind, ends_at, allowance) select user_id, 'plan', now() + interval '1 month', plans.allowance
  from subscriptions join plans on plans.id = plan_id where user_id = $1 and given and not exists (select 1 from allowance_periods where user_id = $1 and kind = 'plan' and ${IS_OPEN}) on conflict do nothing`, [userId]);

/** A paid month. If it is there already, only an upgrade changes its allowance. */
export async function savePaidMonth(userId: number, { startsAt, endsAt, allowance }: { startsAt: Date; endsAt: Date; allowance: number }) {
  await query("update allowance_periods set ends_at = $2 where user_id = $1 and kind = 'plan' and starts_at < $2 and ends_at > $2", [userId, startsAt]);
  await query(`insert into allowance_periods(user_id, kind, starts_at, ends_at, allowance) values ($1, 'plan', $2, $3, $4)
    on conflict (user_id, kind, starts_at) do update set ends_at = excluded.ends_at, allowance = greatest(allowance_periods.allowance, excluded.allowance)`, [userId, startsAt, endsAt, allowance]);
}
/** The month ends early, or nothing was paid for the next one. */
export const endMonths = (userId: number, at: Date) => query("update allowance_periods set ends_at = greatest($2, starts_at) where user_id = $1 and kind = 'plan' and ends_at > $2", [userId, at]);
