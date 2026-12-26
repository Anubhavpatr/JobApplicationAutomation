import net from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { environment } from "../src/config/environment.ts";
import { openTransaction } from "../src/database/postgres/transaction.ts";
import { rankJobs } from "../src/features/jobs/ranking.ts";
import { addJob, answerAll, call, carefulAi, close, forms, lever, queue, reset, start, stop, until, user } from "./support/bench.ts";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));

const used: string[] = [];
const database = Number(new URL(environment.databaseUrl).port);
/** Watches every connection of this program, whichever library opens it. */
function watch() {
  for (const method of ["connect", "write"] as const) {
    const real = net.Socket.prototype[method] as (...args: unknown[]) => unknown;
    vi.spyOn(net.Socket.prototype, method).mockImplementation(function (this: net.Socket, ...args: unknown[]) {
      const [options] = [args[0]].flat(2) as { port?: number }[];
      const port = method === "connect" ? Number(options?.port ?? options) : this.remotePort;
      if (openTransaction() && port && port !== database) used.push(`${method} to port ${port}\n${new Error().stack}`);
      return real.apply(this, args);
    } as never);
  }
}
beforeAll(async () => { await reset(); watch(); });
afterAll(async () => { vi.restoreAllMocks(); await stop(); await close(); });

it("would notice a call inside a transaction", async () => {
  const { inTransaction } = await import("../src/database/postgres/transaction.ts");
  await inTransaction(async () => { await fetch(`${forms.url}/lever/1`).then((response) => response.text()); });
  expect(used.length).toBeGreaterThan(0);
  used.length = 0;
});

it("uses no connection but the database's while a transaction is open, from an uploaded resume to a submitted application", async () => {
  await start();
  carefulAi({ other: (request) => (request.includes("You suggest job titles") ? { text: '{"titles":["Engineer"]}' } : undefined) });
  const { step } = (await call("POST", "/search/suggestions")).body;
  await vi.waitFor(async () => expect((await call("GET", `/steps/${step}`)).body.status).toBe("done"), { timeout: 30_000 });
  await call("PUT", "/applications/work", { paused: false });
  await queue(await addJob("lever/1"), await addJob("greenhouse/1?letter=text"));
  await rankJobs([user.id]);
  await Promise.all([until(1, "needs_answers"), until(2, "needs_answers")]);
  await answerAll({ ...lever, authorised: "Yes", hear: "Job Board", Privacy: "Yes" });
  const [first] = await Promise.all([until(1, "ready"), until(2, "ready")]);
  await call("PUT", "/applications/1/letter", { text: "Dear Hiring Team,\n\nHello.", send: true, updatedAt: first.updatedAt });
  await vi.waitFor(async () => expect((await call("GET", "/applications/work")).body.counts.ready).toBe(1), { timeout: 10_000 });
  const again = await until(1, "ready");
  expect((await call("POST", "/applications/1/approve", { updatedAt: again.updatedAt })).status).toBe(200);
  await until(1, "submitted");
  expect(used).toEqual([]);
});
