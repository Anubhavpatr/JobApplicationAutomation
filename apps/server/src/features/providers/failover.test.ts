import { describe, expect, it, vi } from "vitest";
import { AiError, type AiProblem } from "../../integrations/ai/ai-provider.ts";
import { tryInOrder } from "./failover.ts";
import type { Candidate } from "./providers.rules.ts";

const [first, second, third] = (["claude", "gemini", "groq"] as const).map((provider): Candidate => ({ provider, model: "m", ownKey: false }));
const failing = (kind: AiProblem, ...providers: string[]) => vi.fn(async ({ provider }: Candidate) => {
  if (providers.includes(provider)) throw new AiError(`${provider} failed`, kind);
  return provider;
});

describe("switching to another provider", () => {
  it.each<AiProblem>(["key", "limit", "credit", "unreachable", "provider", "request"])("happens after the problem: %s", async (kind) => {
    const onFailure = vi.fn(async () => {});
    expect(await tryInOrder([first, second, third], failing(kind, "claude"), { onFailure })).toEqual({ result: "gemini", candidate: second });
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(first, expect.any(AiError));
  });
  it.each<AiProblem>(["reply", "stopped"])("does not happen after: %s", async (kind) => {
    const ask = failing(kind, "claude");
    await expect(tryInOrder([first, second], ask, { onFailure: async () => {} })).rejects.toThrow("claude failed");
    expect(ask).toHaveBeenCalledOnce();
  });
  it("does not happen after a fault of our own", async () => {
    const ask = vi.fn(async () => { throw new TypeError("bug"); });
    await expect(tryInOrder([first, second], ask, { onFailure: async () => {} })).rejects.toThrow("bug");
    expect(ask).toHaveBeenCalledOnce();
  });
  it("gives the last problem when all fail, and stops after 4 attempts", async () => {
    const ask = failing("provider", "claude", "gemini", "groq");
    await expect(tryInOrder([first, second, third, first, second], ask, { onFailure: async () => {} })).rejects.toMatchObject({ message: "claude failed", affectsAll: true });
    expect(ask).toHaveBeenCalledTimes(4);
  });
  it("stops when the time is over", async () => {
    const ask = vi.fn(async () => { await new Promise((done) => setTimeout(done, 30)); throw new AiError("slow", "unreachable"); });
    await expect(tryInOrder([first, second, third], ask, { onFailure: async () => {}, mostMs: 20 })).rejects.toThrow("slow");
    expect(ask).toHaveBeenCalledOnce();
  });
  it("says so when there is nothing to try", async () => {
    await expect(tryInOrder([], failing("key"), { onFailure: async () => {} })).rejects.toMatchObject({ affectsAll: true });
  });
});
