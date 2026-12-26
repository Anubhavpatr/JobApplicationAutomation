import { SHARED_PROVIDER_IDS, SystemSettingsSchema, type Settings } from "@jobpilot/contracts";
import { describe, expect, it } from "vitest";
import { inOrder } from "../providers/providers.rules.ts";
import { STARTING_MODELS } from "../providers/starting-models.ts";
import { choosePeriod, DOLLAR, highestCost, inPayingOrder, percentUsed } from "./allowance.rules.ts";

const price = { inputPrice: 4, cachedPrice: 0.2, outputPrice: 20 };

describe("who pays for an AI request, as in the intent", () => {
  const settings: Pick<Settings, "provider" | "models" | "mayFollow" | "providersOff"> = { provider: "automatic", models: {}, mayFollow: true, providersOff: [] };
  const models = [{ provider: "claude" as const, model: "big" }, { provider: "gemini" as const, model: "middle" }];
  const ways = (ownKey: boolean, allowance: boolean) =>
    inOrder({ settings, models, ownKeys: ownKey ? ["gemini"] : [], sharedKeys: allowance ? ["claude", "gemini"] : [] }).map(({ provider, ownKey }) => `${ownKey ? "own" : "shared"} ${provider}`);
  it("uses an own key first, and ours only if it fails and there is an allowance", () => expect(ways(true, true)).toEqual(["own gemini", "shared claude", "shared gemini"]));
  it("never uses ours without an allowance", () => expect(ways(true, false)).toEqual(["own gemini"]));
  it("uses ours without an own key", () => expect(ways(false, true)).toEqual(["shared claude", "shared gemini"]));
  it("uses nothing with neither", () => expect(ways(false, false)).toEqual([]));
});

it("sets aside at least what a request can cost", () => {
  expect(highestCost([], 6_000, price)).toBe(3_000 * 1.25 * 4 + 6_000 * 20);
  expect(highestCost(["abc", undefined, "é"], 0, price)).toBe(3_005 * 1.25 * 4); // letters outside English can take more tokens
});

it.each(SHARED_PROVIDER_IDS)("lets the trial we ship pay for documents until it is nearly used up, with a key for %s alone", (provider) => {
  const allowance = SystemSettingsSchema.parse({}).trialDollars * DOLLAR;
  const texts = ["x".repeat(3_000), "x".repeat(5_000), "x".repeat(8_000)]; // instructions, a resume and a job advert
  const costs = STARTING_MODELS.filter((model) => model.provider === provider).map((model) => highestCost(texts, 20_000, model));
  expect(choosePeriod([{ id: 1, allowance, used: allowance * 0.8, reserved: 0 }], Math.min(...costs))).toBe(1);
});

it("lets the plan pay before the trial, and the newest month before the one that just ended", () => {
  const at = (day: number) => new Date(2026, 0, day);
  expect(inPayingOrder([{ kind: "trial" as const, startsAt: at(1) }, { kind: "plan" as const, startsAt: at(2) }, { kind: "plan" as const, startsAt: at(9) }]).map(({ kind, startsAt }) => [kind, startsAt.getDate()])).toEqual([["plan", 9], ["plan", 2], ["trial", 1]]);
});

it("finds what can pay, counting what other requests set aside", () => {
  const period = (id: number, used: number, reserved: number) => ({ id, allowance: 100, used, reserved });
  expect(choosePeriod([period(1, 50, 20)], 30)).toBe(1);
  expect(choosePeriod([period(1, 50, 21)], 30)).toBe("busy");
  expect(choosePeriod([period(1, 71, 0)], 30)).toBe("none");
  expect(choosePeriod([period(1, 71, 0), period(2, 0, 0)], 30)).toBe(2);
  expect(choosePeriod([], 1)).toBe("none");
});

it("shows everything as used only when nothing is left", () => {
  expect([[0, 10], [8, 10], [999, 1000], [10, 10], [0, 0]].map(([used, allowance]) => percentUsed({ used, allowance }))).toEqual([0, 80, 99, 100, 100]);
});
