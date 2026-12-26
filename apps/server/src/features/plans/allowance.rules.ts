import { UserFacingError } from "../../errors/user-facing-error.ts";
import { costOf, type Price } from "../ai/cost.ts";

/** One dollar in the unit that everything is counted in. */
export const DOLLAR = 1_000_000;
/** Roughly what one application costs, until enough of them were measured. */
export const TYPICAL_APPLICATION = 0.15 * DOLLAR;

/** The provider adds the form of the reply and a few words of its own. */
const EXTRA_TOKENS = 3_000;
const bytes = new TextEncoder();
/** The most a request can cost. No provider makes more than one token of one byte, and the reply has a limit. Writing to the cache costs the most. */
export const highestCost = (texts: (string | undefined)[], maxTokens: number, price: Price) =>
  costOf({ written: texts.reduce((sum, text) => sum + bytes.encode(text ?? "").length, EXTRA_TOKENS), input: 0, cached: 0, output: maxTokens }, price);

/** What is left does not cover the most that a request to this model can cost. A cheaper model may still fit. */
export class TooExpensive extends UserFacingError {
  constructor() { super("What is left of your AI allowance is not enough for this. Choose a plan, or wait until your plan renews.", 409); }
}

export interface Period { id: number; kind: "trial" | "plan"; startsAt: Date; endsAt: Date | null; allowance: number; used: number }

/** The plan pays first, and what is left of the trial after it. */
export const inPayingOrder = <T extends Pick<Period, "kind" | "startsAt">>(periods: T[]) =>
  periods.toSorted((a, b) => (a.kind === b.kind ? b.startsAt.getTime() - a.startsAt.getTime() : a.kind === "plan" ? -1 : 1));

/** Where the amount fits, given what other requests have set aside. `busy` if it fits once those are done, `none` if it does not. */
export function choosePeriod(periods: (Pick<Period, "id" | "allowance" | "used"> & { reserved: number })[], amount: number): number | "busy" | "none" {
  const fitting = periods.find(({ allowance, used, reserved }) => used + reserved + amount <= allowance);
  if (fitting) return fitting.id;
  return periods.some(({ allowance, used, reserved }) => reserved > 0 && used + amount <= allowance) ? "busy" : "none";
}

/** 100 only if really nothing is left. */
export const percentUsed = ({ used, allowance }: Pick<Period, "used" | "allowance">) => (used >= allowance ? 100 : Math.min(99, Math.round((used / allowance) * 100)));
export const canPay = ({ used, allowance }: Pick<Period, "used" | "allowance">) => used < allowance;
