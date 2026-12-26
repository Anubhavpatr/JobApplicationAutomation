import type { Step } from "@jobpilot/contracts";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { query } from "../src/database/postgres/connection.ts";
import type * as kafka from "../src/integrations/kafka/kafka.ts";
import { addTestAccount, PASSWORD } from "./support/accounts.ts";
import { ai, call, close, configure, reset, start, stop, user } from "./support/bench.ts";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));
/** The real Kafka, with a way to disturb what is sent to it. */
const queue = vi.hoisted(() => ({ fault: "none" as "none" | "down" | "loses" | "repeats", sent: [] as unknown[] }));
vi.mock("../src/integrations/kafka/kafka.ts", async (original) => {
  const real = await original<typeof kafka>();
  return {
    ...real,
    send: async (...[topic, messages]: Parameters<typeof real.send>) => {
      if (queue.fault === "down") throw new Error("Not connected");
      queue.sent.push(...messages);
      if (queue.fault === "loses") return;
      await real.send(topic, queue.fault === "repeats" ? [...messages, ...messages, ...messages] : messages);
    },
  };
});

const TITLES = JSON.stringify({ titles: ["Engineer"] });
/** The result of the step cannot be saved for a while, for a reason that nobody knows. */
const breakSaving = () => query("alter table user_search add constraint broken check (false) not valid");
const repairSaving = () => query("alter table user_search drop constraint if exists broken");
beforeEach(async () => { await repairSaving(); queue.fault = "none"; queue.sent.length = 0; await reset(); ai.answerWith(() => ({ text: TITLES })); });
afterEach(stop);
afterAll(close);

/** The simplest step: one request to the AI, and its result is saved. */
const suggest = async () => (await call("POST", "/search/suggestions")).body.step as number;
const read = async (id: number) => (await query<Step & { attempts: number }>("select id::int, kind, status, reason, attempts from steps where id = $1", [id]))[0];
const until = (id: number, status: Step["status"]) => vi.waitFor(async () => { const step = await read(id); expect(step.status).toBe(status); return step; }, { timeout: 30_000, interval: 50 });

it("sends only the number, kind and tracing number of a step, and gives the result to its owner alone", async () => {
  await start();
  const id = await suggest();
  expect(await until(id, "done")).toMatchObject({ attempts: 1, reason: null });
  expect((await call("GET", "/search")).body.suggestedTitles).toContain("Engineer");
  expect(queue.sent).toEqual([{ step: id, kind: "suggest_titles", trace: expect.stringMatching(/^[0-9a-f]{16}$/) }]);
  expect((await call("GET", `/steps/${id}`)).body).toMatchObject({ id, status: "done" });
  expect((await call("GET", `/steps/${id}`, undefined, await addTestAccount("Ben"))).status).toBe(404);
});

it("keeps work in Postgres while Kafka is away, and sends it when Kafka is back", async () => {
  queue.fault = "down";
  await start();
  const id = await suggest();
  await new Promise((resolve) => setTimeout(resolve, 2_500)); // the publisher has tried by now
  expect(await read(id)).toMatchObject({ status: "pending", attempts: 0 });
  queue.fault = "none";
  await until(id, "done");
  expect(ai.received).toHaveLength(1);
});

it("sends a step again that Kafka lost", async () => {
  queue.fault = "loses";
  await start();
  const id = await suggest();
  await until(id, "published");
  queue.fault = "none";
  await query("update steps set sent_at = now() - interval '11 minutes'");
  await until(id, "done");
  expect(ai.received).toHaveLength(1);
});

it("does the work once when messages arrive several times", async () => {
  queue.fault = "repeats";
  await start();
  await until(await suggest(), "done");
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(ai.received).toHaveLength(1);
});

it("continues at once after a stop, without counting the attempt", async () => {
  let answer = (_: unknown) => {};
  ai.answerWith(() => ({ text: TITLES, after: new Promise((resolve) => { answer = resolve; }) }));
  await start();
  const id = await suggest();
  await vi.waitUntil(() => ai.received.length === 1, { timeout: 20_000 });
  const stopping = stop();
  await until(id, "retrying");
  answer(undefined);
  await stopping;
  expect(await read(id)).toMatchObject({ status: "retrying", attempts: 0 }); // the late result was not used
  ai.answerWith(() => ({ text: TITLES }));
  await start();
  expect(await until(id, "done")).toMatchObject({ attempts: 1 });
});

it("gives a step to another worker when the first one falls silent, and ignores the first one's late result", async () => {
  const waiting: ((_: unknown) => void)[] = [];
  ai.answerWith(() => ({ text: JSON.stringify({ titles: [`Answer ${ai.received.length}`] }), after: new Promise((resolve) => { waiting.push(resolve); }) }));
  await start();
  const id = await suggest();
  await vi.waitUntil(() => waiting.length === 1, { timeout: 20_000 });
  await query("update steps set claimed_until = now() - interval '1 second'"); // as if it had not said a word for two minutes
  await vi.waitUntil(() => waiting.length === 2, { timeout: 20_000 });
  waiting[0](undefined);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await read(id)).toMatchObject({ status: "processing" });
  waiting[1](undefined);
  await until(id, "done");
  const titles = (await call("GET", "/search")).body.suggestedTitles;
  expect(titles).toContain("Answer 2");
  expect(titles).not.toContain("Answer 1");
});

it("tries again after a passing problem, and gives up after five attempts", async () => {
  await breakSaving();
  await start();
  const id = await suggest();
  await vi.waitUntil(async () => (await read(id)).attempts >= 2, { timeout: 20_000, interval: 20 });
  await repairSaving();
  expect((await until(id, "done")).attempts).toBeGreaterThanOrEqual(2);

  await breakSaving();
  const failing = await suggest();
  expect(await until(failing, "failed")).toMatchObject({ attempts: 5, reason: expect.any(String) });

  // The admin sees that it failed, but not what it was about, and can start it again.
  const admin = await addTestAccount("Root", "admin");
  const failed = await call("GET", "/admin/steps/failed", undefined, admin);
  expect(failed.body).toEqual({ total: 1, steps: [{ id: failing, kind: "suggest_titles", account: "Asha", attempts: 5, error: expect.any(String), reason: null, trace: expect.any(String), failedAt: expect.any(String) }] });
  await repairSaving();
  expect((await call("POST", `/admin/steps/${failing}/retry`, undefined, admin)).body.total).toBe(0);
  await until(failing, "done");
  expect((await call("POST", `/admin/steps/${failing}/retry`, undefined, admin)).status).toBe(409);
});

it("waits without using attempts while nothing can work, and continues when the user changes something", async () => {
  ai.answerWith(() => ({ status: 401 }));
  await start();
  const id = await suggest();
  expect(await until(id, "waiting")).toMatchObject({ attempts: 0, reason: expect.stringMatching(/API key/) });
  ai.answerWith(() => ({ text: TITLES }));
  await call("PUT", "/settings/keys/custom", { key: "a-new-key", password: PASSWORD });
  expect(await until(id, "done")).toMatchObject({ attempts: 1 });
  expect(user.id).toBe(1);
});

it("undoes the change if its step cannot be saved, so neither exists without the other", async () => {
  await query("alter table steps add constraint refused check (kind <> 'suggest_titles')");
  try {
    expect((await call("POST", "/search/suggestions")).status).toBe(500);
    expect(await query("select 1 from outbox")).toEqual([]);
  } finally {
    await query("alter table steps drop constraint refused");
  }
});
