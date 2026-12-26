import { HELP_CHANGES, type ModelEntry } from "@jobpilot/contracts";
import { expect, it } from "vitest";
import { chooseModel, factsFrom, instructionFor } from "./answer-help.rules.ts";

const model = (provider: ModelEntry["provider"], name: string, outputPrice: number): ModelEntry => ({ provider, model: name, inputPrice: 1, cachedPrice: 1, outputPrice });
const models = [model("claude", "big", 20), model("gemini", "middle", 7), model("claude", "small", 0.5), model("groq", "tiny", 0.3)];
const candidates = [{ provider: "claude" as const, model: "big", ownKey: false }, { provider: "gemini" as const, model: "middle", ownKey: false }];

it("knows what every button asks for", () => {
  expect(new Set(HELP_CHANGES.map(instructionFor)).size).toBe(HELP_CHANGES.length);
  expect(instructionFor(undefined)).toBe("");
});
it("turns plain words into a model that this user may use", () => {
  expect(chooseModel("best", candidates, models)).toEqual({ provider: "automatic" });
  expect(chooseModel("fastest", candidates, models)).toEqual({ provider: "claude", model: "small" }); // Groq is not open to them
  expect(chooseModel("fastest", [{ provider: "custom", model: "local", ownKey: true }], models)).toBeUndefined();
  expect(chooseModel({ provider: "gemini", model: "middle" }, candidates, models)).toEqual({ provider: "gemini", model: "middle" });
});
it("collects what the user told us, once each", () => {
  expect(factsFrom(["I used Go for 2 years", " ", "I used Go for 2 years ", "shorter please"])).toBe("I used Go for 2 years\nshorter please");
});
