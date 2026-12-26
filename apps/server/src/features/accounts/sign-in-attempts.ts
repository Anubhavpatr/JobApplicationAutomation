import { query } from "../../database/postgres/connection.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { limitCount } from "../../tracing/metrics.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { hashToken } from "./sessions.service.ts";
import { inWords, nextAttempt, type Attempts, type Limit } from "./sign-in-attempts.rules.ts";

const LIMITS = {
  "sign-in": { most: 5, minutes: 15, grows: true },
  "authenticator code": { most: 5, minutes: 15, grows: true },
  "password check": { most: 5, minutes: 15, grows: true },
  "extension code": { most: 5, minutes: 15, grows: true },
  "password link": { most: 3, minutes: 60, grows: false },
} satisfies Record<string, Limit>;

/**
 * Counts an attempt before it is made, so that many at the same moment cannot slip through. Names are counted whether or not they
 * exist. With the network address included, someone guessing elsewhere cannot lock the real user out (SEC-5).
 */
export async function countAttempt(kind: keyof typeof LIMITS, name: string, address = "") {
  const nameHash = hashToken(name.trim().toLowerCase());
  const key = hashToken(`${kind}|${nameHash}|${address}`);
  const wait = await inTransaction(async () => {
    await query("insert into sign_in_attempts(key, name_hash) values ($1, $2) on conflict do nothing", [key, nameHash]);
    const [row] = await query<Attempts>(`select count, since, blocked_until as "blockedUntil" from sign_in_attempts where key = $1 for update`, [key]);
    const result = nextAttempt(row, LIMITS[kind], new Date());
    if (result.wait === null) await query("update sign_in_attempts set count = $2, since = $3, blocked_until = $4, last_at = now() where key = $1", [key, result.next.count, result.next.since, result.next.blockedUntil]);
    return result.wait;
  });
  if (wait !== null) {
    limitCount.inc({ limit: kind });
    throw new UserFacingError(`Too many attempts. Try again in ${inWords(wait)}.`, 429);
  }
  return {
    /** It was right, so the earlier wrong ones no longer count. */
    succeeded: () => query("delete from sign_in_attempts where key = $1", [key]),
    failed: (by: Parameters<typeof recordActivity>[1]) => recordActivity(kind === "password check" ? "password check refused" : "sign-in refused", by),
  };
}

/** After a new password, for all the names an account signs in with. */
export const forgetAttempts = (names: (string | null)[]) =>
  query("delete from sign_in_attempts where name_hash = any($1)", [names.flatMap((name) => (name ? hashToken(name.trim().toLowerCase()) : []))]);

export const forgetOldAttempts = () => query("delete from sign_in_attempts where last_at < now() - interval '2 days'");
