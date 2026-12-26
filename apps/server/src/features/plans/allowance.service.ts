import type { Allowance } from "@jobpilot/contracts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { getSystemSettings } from "../settings/system-settings.service.ts";
import * as repository from "./allowance.repository.ts";
import { canPay, choosePeriod, DOLLAR, inPayingOrder, percentUsed } from "./allowance.rules.ts";

/** Longer than a request can take. After that, the worker has stopped. */
const RELEASED_AFTER_SECONDS = 10 * 60;
const WARN_AT_PERCENT = 80;

/** What can pay for this user right now, the plan first. Starts the free trial of a new account. */
export async function openPeriods(userId: number) {
  await repository.startTrial(userId, Math.round((await getSystemSettings()).trialDollars * DOLLAR));
  await repository.startGivenMonth(userId);
  return inPayingOrder(await repository.readPeriods(userId));
}

/** Whether the shared keys may be used for this user (PLAN-4). */
export const hasAllowance = async (userId: number) => (await openPeriods(userId)).some(canPay);

export interface Reservation { id: number; period: number }

/** Sets aside the most a request can cost. Without that, it is not sent. The work then waits and continues later. */
export async function reserve(userId: number, amount: number): Promise<Reservation> {
  const period = await inTransaction(async () => {
    const periods = inPayingOrder(await repository.lockPeriods(userId));
    const reserved = await repository.readReserved(periods.map(({ id }) => id));
    const chosen = choosePeriod(periods.map((period) => ({ ...period, reserved: reserved.get(period.id) ?? 0 })), amount);
    return typeof chosen === "number" ? { period: chosen, id: await repository.addReservation(chosen, amount, RELEASED_AFTER_SECONDS) } : chosen;
  });
  if (period === "busy") throw new UserFacingError("Other work is using what is left of your AI allowance. This continues when it is done.", 409);
  if (period === "none") throw new UserFacingError("What is left of your AI allowance is not enough for this. Choose a plan, or wait until your plan renews.", 409);
  return period;
}

/** Counts what the request really cost. A failed request costs the user nothing. */
export async function settle(userId: number, { id, period }: Reservation, cost: number) {
  const after = await inTransaction(() => repository.settle(period, id, cost));
  if (!after || !cost) return;
  const before = { ...after, used: after.used - cost };
  if ([WARN_AT_PERCENT, 100].some((percent) => percentUsed(before) < percent && percentUsed(after) >= percent)) publish({ type: "changed", what: "plan" }, userId);
}

export async function getAllowance(userId: number, hasOwnKey: boolean): Promise<Allowance> {
  const periods = await openPeriods(userId);
  const paying = periods.find(canPay) ?? periods[0];
  return {
    from: paying?.kind ?? "nothing", usedPercent: paying ? percentUsed(paying) : 100, renewsAt: paying?.endsAt?.toISOString() ?? null,
    paused: !hasOwnKey && !periods.some(canPay),
  };
}

export const forgetReservations = repository.forgetReservations;
