import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { startFakeAi } from "../../../tests/support/fake-ai.ts";
import type { AiConnection, AiProblem, AiProvider } from "./ai-provider.ts";
import { claude } from "./claude/claude.ts";
import { openAiCompatible } from "./openai-compatible/openai-compatible.ts";

let ai: Awaited<ReturnType<typeof startFakeAi>>;
beforeAll(async () => { ai = await startFakeAi(); });
beforeEach(() => ai.reset());
afterAll(() => ai.stop());

const request = { model: "test-model", schema: z.object({ city: z.string() }), system: "Extract the city", input: "I live in Pune", maxTokens: 500, timeoutMs: 10_000 };

// Every implementation must pass the same tests.
describe.each<[string, (connection: AiConnection) => AiProvider]>([["claude", claude], ["openAiCompatible", openAiCompatible]])("%s", (_, connect) => {
  const provider = () => connect({ name: "test", apiKey: "test-key", baseUrl: ai.url });

  it("returns checked data and sends the key, model, instructions and input", async () => {
    ai.replyWith({ text: '{"city":"Pune"}' });
    expect((await provider().ask(request)).data).toEqual({ city: "Pune" });
    const sent = ai.received[0];
    expect(sent.headers["x-api-key"] ?? sent.headers.authorization).toMatch(/test-key$/);
    expect(sent.body.model).toBe("test-model");
    expect(JSON.stringify(sent.body)).toContain("Extract the city");
    expect(JSON.stringify(sent.body)).toContain("I live in Pune");
  });
  it("sends shared material before the input", async () => {
    ai.replyWith({ text: '{"city":"Pune"}' });
    await provider().ask({ ...request, context: "SHARED MATERIAL" });
    const { system, messages } = ai.received[0].body;
    const sent = JSON.stringify([system, messages]);
    expect(sent.indexOf("Extract the city")).toBeLessThan(sent.indexOf("SHARED MATERIAL"));
    expect(sent.indexOf("SHARED MATERIAL")).toBeLessThan(sent.indexOf("I live in Pune"));
  });
  it("rejects data of the wrong shape", async () => {
    ai.replyWith({ text: '{"town":"Pune"}' }, { text: '{"town":"Pune"}' });
    await expect(provider().ask(request)).rejects.toThrow(/missing or wrong/);
  });
  it("explains a refused key", async () => {
    ai.replyWith({ status: 401 });
    await expect(provider().ask(request)).rejects.toThrow(/did not accept the API key/);
    ai.replyWith({ status: 401 });
    await expect(provider().listModels()).rejects.toThrow(/did not accept the API key/);
  });
  it("tries again after a rate limit", async () => {
    ai.replyWith({ status: 429, headers: { "retry-after": "0" } }, { text: '{"city":"Pune"}' });
    expect((await provider().ask(request)).data).toEqual({ city: "Pune" });
    expect(ai.received).toHaveLength(2);
  });
  it("says how many tokens were used, and limits the reply", async () => {
    ai.replyWith({ text: '{"city":"Pune"}', use: { input: 600, cached: 400, output: 200 } });
    expect((await provider().ask(request)).use).toEqual({ input: 600, cached: 400, written: 0, output: 200 });
    expect(ai.received[0].body.max_tokens).toBe(500);
  });
  it("says what a reply cost that cannot be used", async () => {
    ai.replyWith({ text: "no JSON", use: { input: 5, cached: 0, output: 7 } });
    await expect(provider().ask(request)).rejects.toMatchObject({ kind: "reply", use: { input: 5, output: 7 } });
  });
  it.each<[AiProblem, object]>([
    ["key", { status: 401 }], ["limit", { status: 429, headers: { "retry-after": "0" } }], ["credit", { status: 402 }], ["provider", { status: 503, headers: { "retry-after": "0" } }], ["request", { status: 404 }],
  ])("tells this kind of problem apart: %s", async (kind, reply) => {
    ai.answerWith(() => reply);
    await expect(provider().ask(request)).rejects.toMatchObject({ kind });
    expect(ai.received.length).toBeLessThanOrEqual(2);
  });
  it("gives up when the time is over", async () => {
    ai.replyWith({ after: new Promise((resolve) => setTimeout(resolve, 400)) });
    await expect(provider().ask({ ...request, timeoutMs: 100 })).rejects.toMatchObject({ kind: "unreachable" });
  });
  it("lists models", async () => {
    expect((await provider().listModels()).toSorted()).toEqual(["model-a", "model-b"]);
  });
  it("explains when the provider cannot be reached", async () => {
    await expect(connect({ name: "test", apiKey: "k", baseUrl: "http://127.0.0.1:9" }).listModels()).rejects.toThrow(/Could not reach/);
  });
});

it("claude refuses an answer that was cut off", async () => {
  ai.replyWith({ text: '{"city":"Pune"}', stopReason: "max_tokens" });
  await expect(claude({ name: "claude", apiKey: "k", baseUrl: ai.url }).ask(request)).rejects.toThrow(/stopped before finishing/);
});

it("openAiCompatible steps down for models without JSON schema support", async () => {
  ai.replyWith({ status: 400 }, { text: '```json\n{"city":"Pune"}\n```' });
  expect((await openAiCompatible({ name: "custom", baseUrl: ai.url }).ask(request)).data).toEqual({ city: "Pune" });
  expect(ai.received.map((sent) => sent.body.response_format?.type)).toEqual(["json_schema", "json_object"]);
});
