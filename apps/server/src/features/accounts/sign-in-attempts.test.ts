import { expect, it } from "vitest";
import { inWords, nextAttempt, type Attempts } from "./sign-in-attempts.rules.ts";

const SIGN_IN = { most: 5, minutes: 15, grows: true };
const LINK = { most: 3, minutes: 60, grows: false };
const start = new Date("2026-01-01T00:00:00Z");
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const none: Attempts = { count: 0, since: start, blockedUntil: null };

/** Makes attempts at these minutes, and gives the wait in minutes of each one that was refused. */
function waits(limit: typeof SIGN_IN, minutes: number[]): (number | null)[] {
  let state = none;
  return minutes.map((minute) => {
    const result = nextAttempt(state, limit, at(minute));
    if (result.wait !== null) return result.wait / 60;
    state = result.next;
    return null;
  });
}

it("allows five sign-ins in 15 minutes, then makes each further one wait longer, up to an hour", () => {
  expect(waits(SIGN_IN, [0, 1, 2, 3, 4, 5, 19, 20, 49, 50, 109])).toEqual([null, null, null, null, null, 14, null, 29, null, 59, null]);
});
it("does not count what is long ago", () => {
  expect(waits(SIGN_IN, [0, 1, 2, 3, 20, 21, 22, 23])).toEqual(Array(8).fill(null));
  expect(waits(SIGN_IN, [0, 0, 0, 0, 0, 60 * 25, 60 * 25, 60 * 25])).toEqual(Array(8).fill(null)); // a day later everything starts again
});
it("allows three links an hour", () => {
  expect(waits(LINK, [0, 10, 20, 30, 61, 62, 63, 64])).toEqual([null, null, null, 30, null, null, null, 57]);
});
it("says how long to wait", () => {
  expect([20, 300, 3600].map(inWords)).toEqual(["a minute", "5 minutes", "an hour"]);
});
