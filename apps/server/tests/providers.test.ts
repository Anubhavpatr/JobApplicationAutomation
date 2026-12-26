import { SettingsSchema, type ProvidersView, type Settings } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { createServer } from "../src/app/server.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { askAi } from "../src/features/ai/ai.service.ts";
import { checkAll, prepareModels } from "../src/features/providers/provider-health.ts";
import { addTestAccount, PASSWORD, removeAccounts, type TestAccount } from "./support/accounts.ts";
import { all, claude, gemini, groq, stopAll } from "./support/fake-providers.ts";

vi.mock("../src/integrations/ai/registry.ts", async (original) => (await import("./support/fake-providers.ts")).pointToFakes(original as never));

let app: FastifyInstance;
let admin: TestAccount;
let asha: TestAccount;
beforeAll(async () => { app = await createServer(); await app.ready(); });
beforeEach(async () => {
  for (const provider of all) { provider.reset(); provider.answerWith(() => pune); }
  await removeAccounts();
  await query("truncate system_settings"); // local addresses are not allowed unless the admin says so
  await query("truncate shared_ai_keys, provider_status, ai_models");
  await prepareModels();
  [admin, asha] = [await addTestAccount("Root", "admin"), await addTestAccount("Asha")];
  for (const provider of ["claude", "gemini", "groq"]) expect((await as(admin)("PUT", `/admin/providers/keys/${provider}`, { key: `shared-${provider}`, password: PASSWORD })).status).toBe(200);
  await settle({});
  for (const provider of all) provider.received.length = 0;
});
afterAll(async () => { await app.close(); await stopAll(); await pool.end(); });

const pune = { text: '{"city":"Pune"}' };
const as = ({ headers }: TestAccount) => async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object) => {
  const response = await app.inject({ method, url: `/api${url}`, headers, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, body: response.json() };
};
const settle = async (settings: Partial<Settings>) => expect((await as(asha)("PUT", "/settings", SettingsSchema.parse({ reuseAiAnswers: false, ...settings }))).status).toBe(200);
const ask = () => askAi(asha.id, { purpose: "titles", schema: z.object({ city: z.string() }), instructions: "Find the city", material: null, untrusted: { text: "I live in Pune" } });
const asked = () => all.map(({ received }) => received.filter(({ body }) => body).length);
const view = async (): Promise<ProvidersView> => (await as(asha)("GET", "/providers")).body;
const uses = () => query("select provider, outcome, switched, own_key as own from ai_use order by id");

it("uses the most capable provider, and the next one while that one is stopped", async () => {
  expect(await ask()).toEqual({ city: "Pune" });
  expect(asked()).toEqual([1, 0, 0]);
  expect(claude.received[0].headers.authorization).toBe("Bearer shared-claude");
  expect(claude.received[0].body.model).toBe("claude-opus-5-6");

  claude.answerWith(() => ({ status: 500 }));
  expect(await ask()).toEqual({ city: "Pune" });
  const tried = asked()[0];
  expect(asked()).toEqual([tried, 1, 0]);
  expect(await view()).toMatchObject({ now: { provider: "gemini", switched: true }, providers: [{ id: "claude", state: "failing", reason: expect.stringContaining("problems") }, { id: "gemini", state: "working" }, {}, {}] });
  await ask();
  expect(asked()).toEqual([tried, 2, 0]); // the one that failed rests
  expect(await uses()).toEqual([
    { provider: "claude", outcome: "ok", switched: false, own: false }, { provider: "claude", outcome: "provider", switched: false, own: false },
    { provider: "gemini", outcome: "ok", switched: true, own: false }, { provider: "gemini", outcome: "ok", switched: true, own: false },
  ]);
});

it.each([["a refused key", { status: 401 }, "failing"], ["a rate limit", { status: 429, headers: { "retry-after": "0" } }, "limited"], ["used-up credit", { status: 400, text: "Your credit balance is too low" }, "limited"]])("switches after %s", async (_, reply, state) => {
  claude.answerWith(() => reply);
  expect(await ask()).toEqual({ city: "Pune" });
  expect(asked()[1]).toBe(1);
  expect((await view()).providers[0].state).toBe(state);
});

it("says that work has to wait when every provider fails, and goes on when one is back", async () => {
  for (const provider of all) provider.answerWith(() => ({ status: 503 }));
  await expect(ask()).rejects.toMatchObject({ affectsAll: true });
  const before = asked();
  await expect(ask()).rejects.toMatchObject({ affectsAll: true });
  expect(asked()).toEqual(before);
  expect((await view()).now).toBeNull();
  for (const provider of all) provider.answerWith(() => pune);
  await query("update provider_status set rest_until = now() - interval '1 second'");
  expect(await ask()).toEqual({ city: "Pune" });
});

it("sends nothing to a provider that is switched off", async () => {
  await settle({ providersOff: ["claude", "gemini"] });
  groq.answerWith(() => ({ status: 503 }));
  await expect(ask()).rejects.toThrow();
  expect(asked().slice(0, 2)).toEqual([0, 0]);
  expect((await as(asha)("PUT", "/providers/choice", { provider: "claude" })).status).toBe(409);
});

it("starts with the choice of the user, and lets others follow only if they want that", async () => {
  expect((await as(asha)("PUT", "/providers/choice", { provider: "groq", model: "openai/gpt-oss-20b" })).body.now).toMatchObject({ provider: "groq", model: "openai/gpt-oss-20b", switched: false });
  await ask();
  expect(groq.received[0].body.model).toBe("openai/gpt-oss-20b");
  expect((await as(asha)("PUT", "/providers/choice", { provider: "groq", model: "not-listed" })).status).toBe(400);
  await settle({ provider: "groq", mayFollow: false });
  groq.answerWith(() => ({ status: 401 }));
  await expect(ask()).rejects.toMatchObject({ kind: "key" });
  expect(asked().slice(0, 2)).toEqual([0, 0]);
});

it("uses an own key first, and the shared ones when it stops working", async () => {
  expect((await as(asha)("PUT", "/settings/keys/groq", { key: "own-groq", password: PASSWORD })).body.keys.groq).toBe("own");
  await ask();
  expect(groq.received.at(-1)!.headers.authorization).toBe("Bearer own-groq");
  groq.answerWith(() => ({ status: 402 }));
  await ask();
  expect(asked()[0]).toBe(1);
  expect(await uses()).toEqual([{ provider: "groq", outcome: "ok", switched: false, own: true }, { provider: "groq", outcome: "credit", switched: false, own: true }, { provider: "claude", outcome: "ok", switched: true, own: false }]);
  // The other user is not affected by a key that is not theirs.
  const ben = await addTestAccount("Ben");
  expect((await as(ben)("GET", "/providers")).body.providers[2]).toMatchObject({ id: "groq", state: "working", ownKey: false });
});

it("checks all providers at the same time, without asking anything", async () => {
  let release = () => {};
  const slow = new Promise<void>((resolve) => { release = resolve; });
  claude.replyWith({ after: slow });
  gemini.replyWith({ status: 401 });
  const checking = checkAll();
  await vi.waitUntil(async () => (await view()).providers[2].checkedAt); // Groq is done, although Claude is still busy
  release();
  await checking;
  const { providers } = await view();
  expect(providers.map(({ state }) => state)).toEqual(["working", "failing", "working", "no key"]);
  expect(providers[0].checkedAt).not.toBeNull();
  expect(asked()).toEqual([0, 0, 0]);
});

it("lets the admin change order and prices, and never shows a key", async () => {
  const model = { provider: "groq", model: "best", inputPrice: 2, cachedPrice: 1, outputPrice: 10 };
  const { body } = await as(admin)("PUT", "/admin/models", { models: [model] });
  expect(body.models).toEqual([model]);
  expect(body.providers).toMatchObject([{ id: "claude", key: "saved" }, {}, {}]);
  expect((await as(admin)("PUT", "/admin/models", { models: [model, model] })).status).toBe(400);
  await ask();
  expect(groq.received[0].body.model).toBe("best");
  // 1,000 tokens sent, of which 400 again, and 200 received.
  expect(await query("select input_tokens as input, cached_tokens as cached, output_tokens as output, cost::int from ai_use")).toEqual([{ input: 600, cached: 400, output: 200, cost: 600 * 2 + 400 * 1 + 200 * 10 }]);
  const { users, models } = (await as(admin)("GET", "/admin/usage?days=7")).body;
  expect(users).toEqual([expect.objectContaining({ name: "Asha", requests: 1, failed: 0, cost: 0.0036 })]);
  expect(models).toEqual([{ provider: "groq", model: "best", requests: 1, failed: 0, cost: 0.0036 }]);

  const everything = JSON.stringify([await as(admin)("GET", "/admin/providers"), await view(), await as(asha)("GET", "/settings"), await query("select * from shared_ai_keys")]);
  expect(everything).not.toMatch(/shared-(?:claude|gemini|groq)/);
  expect((await as(admin)("PUT", "/admin/providers/keys/groq", { key: "x", password: "wrong" })).status).not.toBe(200);
  expect((await as(admin)("DELETE", "/admin/providers/keys/claude")).body.providers[0]).toMatchObject({ key: "none", state: "no key" });
});

it("never sends the key of a custom provider to another address", async () => {
  const { body: system } = await as(admin)("GET", "/admin/system");
  await as(admin)("PUT", "/admin/system", { ...system, allowLocalAddresses: true });
  const saveKey = () => as(asha)("PUT", "/settings/keys/custom", { key: "own-custom", password: PASSWORD });
  expect((await saveKey()).status).toBe(409); // it would belong to no address
  const custom = { provider: "custom" as const, mayFollow: false, models: { custom: "local" } };
  await settle({ ...custom, customBaseUrl: groq.url });
  expect((await saveKey()).body.keys.custom).toBe("own");
  await settle({ ...custom, customBaseUrl: groq.url, perCompanyLimit: 2 }); // another change keeps it
  await ask();
  expect(groq.received.at(-1)!.headers.authorization).toBe("Bearer own-custom");

  await settle({ ...custom, customBaseUrl: gemini.url });
  expect((await as(asha)("GET", "/settings")).body.keys.custom).toBe("none");
  await as(asha)("GET", "/settings/models/custom");
  await ask();
  expect(gemini.received.length).toBeGreaterThan(1);
  expect(JSON.stringify(gemini.received.map(({ headers }) => headers))).not.toContain("own-custom");
  await as(admin)("PUT", "/admin/system", system);
});

it("refuses a custom address inside the own network, unless the admin allows it", async () => {
  await settle({ provider: "custom", mayFollow: false, customBaseUrl: groq.url, models: { custom: "local" } });
  await expect(ask()).rejects.toThrow(/own network/);
  expect((await as(asha)("GET", "/settings/models/custom")).status).toBe(400);
  expect(groq.received).toHaveLength(0);
  const { body } = await as(admin)("GET", "/admin/system");
  await as(admin)("PUT", "/admin/system", { ...body, allowLocalAddresses: true });
  expect(await ask()).toEqual({ city: "Pune" });
  await as(admin)("PUT", "/admin/system", body);
});
