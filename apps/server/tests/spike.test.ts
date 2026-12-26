import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { query } from "../src/database/postgres/connection.ts";
import { addSteps } from "../src/features/steps/steps.service.ts";
import { addTestAccount, type TestAccount } from "./support/accounts.ts";
import { addJob, call, carefulAi, close, configure, profile, queue, reset, start, stop, until } from "./support/bench.ts";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 60_000 });
vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));
beforeAll(reset);
afterAll(async () => { await stop(); await close(); });

const STEPS = 1_000;
const AT_ONCE = 20;

it("finishes 1,000 AI steps of several users beside form work: none lost, in turn, within the limits, and the dashboard stays quick", async () => {
  const users: TestAccount[] = [];
  for (const name of ["Ben", "Chen", "Devi", "Ella"]) {
    const user = await addTestAccount(name);
    await configure({ aiSteps: AT_ONCE, workers: 2 }, user);
    await call("PUT", "/profile", profile, user);
    users.push(user);
  }
  let running = 0;
  let most = 0;
  let asked = 0;
  const careful = JSON.stringify({ titles: ["Engineer"] });
  const applications = await Promise.all([1, 2, 3, 4].map((n) => addJob(`lever/${n}`)));
  await queue(...applications);
  // Ben's queue is long and comes first. The others add theirs afterwards.
  const share = [STEPS - 300, 100, 100, 100];
  for (const [index, user] of users.entries()) await addSteps(Array.from({ length: share[index] }, () => ({ kind: "suggest_titles" as const, userId: user.id, input: { fresh: true } })));

  const titles = () => {
    running++; asked++; most = Math.max(most, running);
    return { text: careful, after: new Promise((resolve) => setTimeout(resolve, 300)).then(() => { running--; }) };
  };
  carefulAi({ other: (request) => (request.includes("You suggest job titles") ? titles() : undefined) });

  await start();
  const slowest: number[] = [];
  const done = async () => (await query<{ count: number }>("select count(*)::int from steps where kind = 'suggest_titles' and status = 'done'"))[0].count;
  let checked = false;
  for (;;) {
    const began = performance.now();
    expect((await call("GET", "/applications/work")).status).toBe(200);
    expect((await call("GET", "/search")).status).toBe(200);
    slowest.push(performance.now() - began);
    const count = await done();
    if (!checked && count >= 200) {
      checked = true;
      const perUser = await query<{ count: number }>("select count(*)::int from steps where kind = 'suggest_titles' and status = 'done' group by user_id");
      expect(perUser).toHaveLength(4);
      expect(Math.min(...perUser.map(({ count }) => count))).toBeGreaterThan(20); // nobody waits for Ben's queue
    }
    if (count === STEPS) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  for (const id of applications.map((_, index) => index + 1)) await until(id, "needs_answers"); // forms went on beside it
  slowest.sort((a, b) => a - b);
  expect(asked).toBe(STEPS); // each once
  expect(most).toBeLessThanOrEqual(AT_ONCE);
  expect(most).toBeGreaterThan(AT_ONCE / 2);
  expect(slowest[Math.floor(slowest.length * 0.95)]).toBeLessThan(1_000);
  expect(await query("select 1 from steps where status <> 'done' limit 1")).toEqual([]);
});
