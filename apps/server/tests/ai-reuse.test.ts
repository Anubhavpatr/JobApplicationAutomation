import { emptyProfile, SettingsSchema, type Settings } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { createServer } from "../src/app/server.ts";
import { environment } from "../src/config/environment.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { qdrant } from "../src/database/qdrant/connection.ts";
import { connectRedis, disconnectRedis, redis } from "../src/database/redis/connection.ts";
import { askAi, askAiEach, prepareStoredAnswers } from "../src/features/ai/ai.service.ts";
import { addTestAccount, removeAccounts, type TestAccount } from "./support/accounts.ts";
import { runStep } from "./support/run-step.ts";
import { startFakeAi } from "./support/fake-ai.ts";

// Every text gets the same vector, so all questions look alike and only the other checks can tell them apart.
vi.mock("../src/integrations/embeddings/embeddings.ts", () => ({ EMBEDDING_SIZE: 384, embed: async (texts: string[]) => texts.map(() => new Array(384).fill(0.05)) }));

let app: FastifyInstance;
let user: TestAccount;
let other: TestAccount;
let ai: Awaited<ReturnType<typeof startFakeAi>>;
beforeAll(async () => { ai = await startFakeAi(); app = await createServer(); await connectRedis(); });
beforeEach(async () => {
  ai.reset();
  vi.restoreAllMocks();
  await removeAccounts();
  [user, other] = [await addTestAccount("Asha"), await addTestAccount("Ben")];
  await redis.flushDb();
  await prepareStoredAnswers();
  await qdrant.delete(`${environment.vectorPrefix}ai_questions_by_user`, { wait: true, filter: {} });
  await choose({});
  await choose({}, other);
});
afterAll(async () => { await app.close(); await ai.stop(); if (redis.isOpen) disconnectRedis(); await pool.end(); });

const choose = (settings: Partial<Settings>, { headers } = user) => app.inject({
  method: "PUT", url: "/api/settings", headers,
  payload: SettingsSchema.parse({ provider: "custom", customBaseUrl: ai.url, models: { custom: "fake" }, ...settings }),
});
const reuse = async (method: "GET" | "DELETE" = "GET", { headers } = user) => (await app.inject({ method, url: "/api/ai/reuse", headers })).json();

const City = z.object({ city: z.string() });
const pune = { text: '{"city":"Pune"}' };
const goa = { text: '{"city":"Goa"}' };
const ask = (change: Partial<Parameters<typeof askAi<{ city: string }>>[1]> = {}, by = user) => askAi(by.id, { purpose: "titles", schema: City, instructions: "Find the city", material: null, untrusted: { text: "I live in Pune" }, ...change });

const Reply = z.object({ answer: z.string() });
const each = (questions: (string | { question: string; details: string })[], material = "resume v1", by = user) =>
  askAiEach(by.id, { purpose: "answers", schema: Reply, instructions: "Answer from the resume", material, questions: questions.map((item) => (typeof item === "string" ? { question: item } : item)) });
const replyEach = (...answers: string[]) => ({ text: JSON.stringify({ answers: answers.map((answer, index) => ({ number: index + 1, answer: { answer } })) }) });

it("does not send an identical request twice", async () => {
  ai.replyWith(pune, goa);
  expect(await ask()).toEqual({ city: "Pune" });
  expect(await ask()).toEqual({ city: "Pune" });
  expect(ai.received).toHaveLength(1);
  expect(await reuse()).toEqual({ available: true, reused: 1, sent: 1 });
});

it("sends a request again when anything about it differs", async () => {
  ai.replyWith(...Array(6).fill(pune));
  await ask();
  await ask({ untrusted: { text: "I live in Goa" } });
  await ask({ instructions: "Name the city" });
  await ask({ material: "More material" });
  await ask({ schema: z.object({ city: z.string(), country: z.string().optional() }) });
  await choose({ models: { custom: "other-model" } });
  await ask();
  expect(ai.received).toHaveLength(6);
});

it("asks again when a new answer is wanted, and keeps the new one", async () => {
  ai.replyWith(pune, goa);
  await ask();
  expect(await ask({ fresh: true })).toEqual({ city: "Goa" });
  expect(await ask()).toEqual({ city: "Goa" });
  expect(ai.received).toHaveLength(2);
});

it("does not store failures", async () => {
  ai.replyWith({ text: '{"town":"Pune"}' }, { text: '{"town":"Pune"}' }, pune);
  await expect(ask()).rejects.toThrow();
  expect(await ask()).toEqual({ city: "Pune" });
});

it("always asks when reuse is turned off", async () => {
  await choose({ reuseAiAnswers: false });
  ai.replyWith(pune, goa);
  await ask();
  expect(await ask()).toEqual({ city: "Goa" });
  expect(await redis.keys("ai:answer:*")).toEqual([]);
});

it("asks about several questions at once, and later sends only the new ones", async () => {
  ai.replyWith(replyEach("4", "yes"), replyEach("BSc"));
  expect(await each(["How many years of experience do you have with Java?", "Have you managed a team?"])).toEqual([{ answer: "4" }, { answer: "yes" }]);
  // One repeated, one new and one reworded.
  expect(await each(["Have you managed a team?", "Which degree do you have?", "How many years of Java experience do you have?"]))
    .toEqual([{ answer: "yes" }, { answer: "BSc" }, { answer: "4" }]);
  expect(ai.received).toHaveLength(2);
  expect(ai.received[1].body.messages[1].content).not.toMatch(/Java|team/);
  expect(await reuse()).toMatchObject({ reused: 2, sent: 2 });
});

it("does not reuse an answer for a different meaning, resume or set of options", async () => {
  ai.replyWith(...["a", "b", "c", "d"].map((answer) => replyEach(answer)));
  expect(await each(["Have you used Java for 3 years?"])).toEqual([{ answer: "a" }]);
  expect(await each(["Have you used Java for 5 years?"])).toEqual([{ answer: "b" }]);
  expect(await each(["Have you used Java for 3 years?"], "resume v2")).toEqual([{ answer: "c" }]);
  expect(await each([{ question: "Have you used Java for 3 years?", details: "Yes, No" }])).toEqual([{ answer: "d" }]);
});

it("leaves out a question the AI skipped or numbered wrongly, and asks it again next time", async () => {
  ai.replyWith({ text: '{"answers":[{"number":9,"answer":{"answer":"x"}},{"number":2,"answer":{"answer":"yes"}}]}' }, replyEach("4"));
  expect(await each(["Years of Java?", "Have you managed a team?"])).toEqual([undefined, { answer: "yes" }]);
  expect(await each(["Years of Java?", "Have you managed a team?"])).toEqual([{ answer: "4" }, { answer: "yes" }]);
});

it("clears what is stored", async () => {
  ai.replyWith(replyEach("4"), pune, replyEach("5"), goa);
  await each(["Years of Java?"]);
  await ask();
  expect(await reuse("DELETE")).toEqual({ available: true, reused: 0, sent: 0 });
  expect(await each(["Years of Java?"])).toEqual([{ answer: "5" }]);
  expect(await ask()).toEqual({ city: "Goa" });
});

it("suggests titles anew when asked", async () => {
  const profile = emptyProfile();
  profile.facts.fullName = "Asha Rao";
  await app.inject({ method: "PUT", url: "/api/profile", headers: user.headers, payload: profile });
  ai.replyWith({ text: '{"titles":["Engineer"]}' }, { text: '{"titles":["Developer"]}' });
  for (const title of ["Engineer", "Developer"]) {
    const response = await app.inject({ method: "POST", url: "/api/search/suggestions", headers: user.headers });
    await runStep(user.id, response.json().step);
    expect((await app.inject({ method: "GET", url: "/api/search", headers: user.headers })).json().suggestedTitles).toEqual([title]);
  }
});

it("never gives one user an answer that was made for another, and clears only their own", async () => {
  ai.replyWith(pune, goa);
  expect(await ask()).toEqual({ city: "Pune" });
  expect(await ask({}, other)).toEqual({ city: "Goa" }); // the same request, but asked again
  expect([await ask(), await ask({}, other)]).toEqual([{ city: "Pune" }, { city: "Goa" }]);

  ai.replyWith(replyEach("Java"), replyEach("SQL"));
  expect(await each(["Which language do you use?"])).toEqual([{ answer: "Java" }]);
  expect(await each(["Which language do you use?"], undefined, other)).toEqual([{ answer: "SQL" }]);
  expect(await reuse()).toMatchObject({ reused: 1, sent: 2 });

  await reuse("DELETE");
  expect(await reuse()).toMatchObject({ reused: 0, sent: 0 });
  expect(await reuse("GET", other)).toMatchObject({ reused: 1, sent: 2 });
  expect(await each(["Which language do you use?"], undefined, other)).toEqual([{ answer: "SQL" }]);
  expect(ai.received).toHaveLength(4);
});

// Last, because it ends the connection.
it("works without Redis", async () => {
  disconnectRedis();
  ai.replyWith(pune, goa, replyEach("4"));
  expect(await ask()).toEqual({ city: "Pune" });
  expect(await ask()).toEqual({ city: "Goa" });
  expect(await each(["Years of Java?"])).toEqual([{ answer: "4" }]);
  expect((await reuse()).available).toBe(false);
  expect((await app.inject({ method: "DELETE", url: "/api/ai/reuse", headers: user.headers })).statusCode).toBe(503);
  expect((await app.inject({ method: "GET", url: "/api/health", headers: user.headers })).json()).toMatchObject({ ok: true, cache: false });
});
