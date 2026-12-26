import { SettingsSchema, type Settings } from "@jobpilot/contracts";
import { describe, expect, it } from "vitest";
import { afterCheck, afterFailure, inOrder, isResting, withSpareModels, type Known } from "./providers.rules.ts";

const models: Known["models"] = [{ provider: "claude", model: "big" }, { provider: "gemini", model: "middle" }, { provider: "claude", model: "small" }, { provider: "groq", model: "fast" }];
const order = (settings: Partial<Settings>, known: Partial<Known> = {}) =>
  inOrder({ settings: SettingsSchema.parse(settings), ownKeys: [], sharedKeys: ["groq", "gemini", "claude"], models, ...known })
    .map(({ provider, model, ownKey }) => `${ownKey ? "own" : "shared"} ${provider} ${model}`);

describe("the order of providers", () => {
  it("follows the capability of the models when it is automatic", () => {
    expect(order({ provider: "automatic" })).toEqual(["shared claude big", "shared gemini middle", "shared groq fast"]);
  });
  it("uses own keys before shared ones, also if a shared one is more capable", () => {
    expect(order({ provider: "automatic" }, { ownKeys: ["groq", "gemini"] }))
      .toEqual(["own gemini middle", "own groq fast", "shared claude big", "shared gemini middle", "shared groq fast"]);
  });
  it("starts with what the user chose, with the model they chose", () => {
    expect(order({ provider: "claude", models: { claude: "small" } }, { ownKeys: ["groq"] }))
      .toEqual(["shared claude small", "own groq fast", "shared gemini middle", "shared groq fast"]);
  });
  it("lets nothing follow if the user does not want it", () => {
    expect(order({ provider: "gemini", mayFollow: false }, { ownKeys: ["gemini"] })).toEqual(["own gemini middle", "shared gemini middle"]);
  });
  it("never includes a provider that is switched off, also if it was chosen", () => {
    expect(order({ provider: "automatic", providersOff: ["claude"] })).toEqual(["shared gemini middle", "shared groq fast"]);
    expect(order({ provider: "claude", providersOff: ["claude"], mayFollow: false })).toEqual([]);
  });
  it("puts a custom provider last, unless it was chosen", () => {
    const own = { ownKeys: ["custom" as const] };
    expect(order({ provider: "automatic", models: { custom: "local" } }, own)).toEqual(["own custom local", "shared claude big", "shared gemini middle", "shared groq fast"]);
    expect(order({ provider: "automatic", models: { custom: "local" } }, { ownKeys: ["custom", "groq"] }).slice(0, 2)).toEqual(["own groq fast", "own custom local"]);
    expect(order({ provider: "automatic" }, own)).not.toContain("own custom local"); // no model was chosen for it
  });
  it("uses shared keys only for models that have a price", () => {
    expect(order({ provider: "claude", models: { claude: "unknown" } })[0]).toBe("shared claude big");
    expect(order({ provider: "claude", models: { claude: "unknown" } }, { ownKeys: ["claude"] })[0]).toBe("own claude unknown");
  });
});

describe("the models to fall back on when little allowance is left", () => {
  const spare = (settings: Partial<Settings>, ownKeys: Known["ownKeys"] = [], sharedKeys: Known["sharedKeys"] = ["gemini", "claude"]) => {
    const known = { settings: SettingsSchema.parse(settings), sharedKeys, models };
    return withSpareModels(inOrder({ ...known, ownKeys }), known).map(({ provider, model, ownKey }) => `${ownKey ? "own" : "shared"} ${provider} ${model}`);
  };
  it("include every model of a single key", () => expect(spare({ provider: "automatic" }, [], ["claude"])).toEqual(["shared claude big", "shared claude small"]));
  it("follow the capability of the models, after own keys", () => {
    expect(spare({ provider: "automatic" }, ["groq"])).toEqual(["own groq fast", "shared claude big", "shared gemini middle", "shared claude small"]);
  });
  it("stay with the chosen provider first", () => expect(spare({ provider: "claude" })).toEqual(["shared claude big", "shared claude small", "shared gemini middle"]));
  it("respect what the user refused", () => {
    expect(spare({ provider: "claude", mayFollow: false })).toEqual(["shared claude big"]);
    expect(spare({ provider: "automatic", providersOff: ["claude"] })).toEqual(["shared gemini middle"]);
  });
  it("are none without an allowance", () => expect(spare({ provider: "automatic" }, ["groq"], [])).toEqual(["own groq fast"]));
});

describe("rest after failures", () => {
  const now = Date.now();
  const minutes = (status: ReturnType<typeof afterFailure>) => (status.restUntil!.getTime() - now) / 60_000;
  it("grows from 1 to at most 15 minutes", () => {
    let status = afterFailure(undefined, "unreachable", now);
    const rests = [minutes(status)];
    for (let i = 0; i < 4; i++) { status = afterFailure(status, "unreachable", now); rests.push(minutes(status)); }
    expect(rests).toEqual([1, 2, 4, 15, 15]);
  });
  it("is long at once for a refused key or used-up credit", () => {
    expect(minutes(afterFailure(undefined, "key", now))).toBe(15);
    expect(afterFailure(undefined, "credit", now)).toMatchObject({ state: "limited" });
  });
  it("ends early when the provider can be reached again, but not while a limit lasts", () => {
    expect(afterCheck(afterFailure(undefined, "unreachable", now), now)).toMatchObject({ state: "working", failures: 0 });
    expect(afterCheck(afterFailure(undefined, "key", now), now).state).toBe("working");
    const limited = afterFailure(undefined, "limit", now);
    expect(afterCheck(limited, now)).toBe(limited);
    expect(afterCheck(limited, now + 2 * 60_000).state).toBe("working");
  });
  it("is over after its time", () => {
    const status = afterFailure(undefined, "provider", now);
    expect([isResting(status, now), isResting(status, now + 61_000), isResting(undefined, now)]).toEqual([true, false, false]);
  });
});
