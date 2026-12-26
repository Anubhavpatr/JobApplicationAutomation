export interface Attempts { count: number; since: Date; blockedUntil: Date | null }
export interface Limit { most: number; minutes: number; /** Each further attempt doubles the wait, up to an hour. Otherwise counting starts again after it. */ grows: boolean }

const MINUTE = 60_000;
const LONGEST_WAIT = 60 * MINUTE;
const FORGIVEN_AFTER = 24 * 60 * MINUTE;

/** Counts one more attempt. `wait` is set if it is refused, and then it does not count. */
export function nextAttempt({ count, since, blockedUntil }: Attempts, { most, minutes, grows }: Limit, now: Date): { wait: number } | { wait: null; next: Attempts } {
  const time = now.getTime();
  const period = minutes * MINUTE;
  if (blockedUntil && blockedUntil.getTime() > time) return { wait: Math.ceil((blockedUntil.getTime() - time) / 1000) };
  const over = blockedUntil ? time - blockedUntil.getTime() > (grows ? FORGIVEN_AFTER : 0) : time - since.getTime() > period;
  const [counted, from] = over ? [1, now] : [count + 1, since];
  if (counted < most) return { wait: null, next: { count: counted, since: from, blockedUntil: null } };
  const until = grows ? time + Math.min(LONGEST_WAIT, period * 2 ** (counted - most)) : from.getTime() + period;
  return { wait: null, next: { count: counted, since: from, blockedUntil: new Date(until) } };
}

export const inWords = (seconds: number) => (seconds < 90 ? "a minute" : seconds < 3600 ? `${Math.ceil(seconds / 60)} minutes` : "an hour");
