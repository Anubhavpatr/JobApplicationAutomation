import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type * as kafka from "../src/integrations/kafka/kafka.ts";
import { PASSWORD } from "./support/accounts.ts";

/** Imitates Loki. It has to be known before the logger is loaded, which happens with the first import of the backend. */
const loki = await vi.hoisted(async () => {
  const { createServer } = await import("node:http");
  const lines: string[] = [];
  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    for (const { values } of (JSON.parse(raw) as { streams: { values: [string, string][] }[] }).streams) lines.push(...values.map(([, line]) => line));
    response.writeHead(204).end();
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  process.env.LOKI_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { lines, stop: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }) };
});
const messages = vi.hoisted(() => [] as unknown[]);
vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));
vi.mock("../src/integrations/kafka/kafka.ts", async (original) => {
  const real = await original<typeof kafka>();
  return { ...real, send: async (...args: Parameters<typeof real.send>) => { messages.push(...args); await real.send(...args); } };
});

const { addJob, ai, answerAll, app, call, close, lever, profile, queue, reset, start, stop, until } = await import("./support/bench.ts");
/** Read each time, because it is only known after the reset. */
const user = async () => (await import("./support/bench.ts")).user;
const { environment } = await import("../src/config/environment.ts");
const { startMetricsServer } = await import("../src/tracing/metrics-server.ts");
const { registry } = await import("../src/tracing/metrics.ts");

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
beforeAll(reset);
afterAll(async () => { await stop(); await close(); await loki.stop(); });

interface Line { msg: string; trace?: string; application?: number; step?: string; account?: number; service?: string; status?: unknown; route?: string }
const logged = () => loki.lines.map((line) => JSON.parse(line) as Line);
const until200 = (check: () => void) => vi.waitFor(check, { timeout: 15_000, interval: 200 });

it("finds everything about an application under one number, from the click to the result, and records nothing personal", async () => {
  await start();
  const added = await addJob("lever/1");
  await queue(added);
  await until(1, "needs_answers");
  await answerAll(lever);
  await until(1, "ready");

  await until200(() => expect(logged().filter(({ msg, step }) => msg === "Finished a step" && step === "fill_form")).toHaveLength(1));
  const asha = await user();
  const lines = logged();
  const click = lines.find(({ route, status }) => route === "/api/applications" && status === 200)!;
  const chain = lines.filter(({ trace }) => trace === click.trace);
  expect(chain.filter(({ msg }) => msg === "Finished a step").map(({ step }) => step)).toEqual(["read_form", "write_documents", "print_documents", "choose_answers"]);
  expect(new Set(chain.flatMap(({ service }) => service ?? []))).toEqual(new Set(["ai custom", "form page", "kafka", "qdrant", "redis"].filter((name) => chain.some(({ service }) => service === name))));
  expect(chain.some(({ service }) => service === "ai custom")).toBe(true);
  expect(chain.every(({ account }) => account === undefined || account === asha.id)).toBe(true);
  // Answering the questions was another click, and leads to the rest.
  const answered = lines.find(({ msg, step }) => msg === "Finished a step" && step === "fill_form")!;
  expect(lines.some(({ trace, route }) => trace === answered.trace && route === "/api/questions/:id")).toBe(true);
  // The provider is told the number too, so it can be asked about it.
  expect(ai.received.some(({ headers }) => headers["x-request-id"] === click.trace)).toBe(true);

  const everything = JSON.stringify([loki.lines, messages]) + (await registry.metrics());
  const { fullName, email, phone, city } = profile.facts;
  for (const secret of [fullName, email, phone, city, PASSWORD, asha.token, "payment services", "Example Bank", "Dear Hiring Team", "4 weeks", "Notice period"]) expect(everything, secret).not.toContain(secret);
  expect(await registry.metrics()).toMatch(/jobpilot_step_seconds_count\{.*step="fill_form".*\} 1/);
});

it("gives an error a number that leads to its log line", async () => {
  const response = await app.inject({ method: "GET", url: "/api/applications?page=1&state=ready", headers: { ...(await user()).headers, host: "evil.example" } });
  expect(response.statusCode).toBe(403);
  const { body, status } = await call("GET", "/applications/999");
  expect(status).toBe(404);
  await until200(() => expect(logged().find(({ trace }) => trace === body.trace)).toMatchObject({ route: "/api/applications/:id", status: 404 }));
});

it("offers measurements on a port of their own, with nothing in them that identifies a person", async () => {
  const blocker = createServer();
  await new Promise<void>((resolve) => { blocker.listen(0, "127.0.0.1", resolve); });
  environment.metricsPort = (blocker.address() as AddressInfo).port;
  const silent = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await (await startMetricsServer({ refresh: async () => {}, isHealthy: async () => true }))(); // the port is taken, and everything else goes on
  silent.mockRestore();
  await new Promise((resolve) => { blocker.close(resolve); });

  const stopMetrics = await startMetricsServer({ refresh: async () => {}, isHealthy: async () => false });
  const address = `http://127.0.0.1:${environment.metricsPort}`;
  expect(await (await fetch(`${address}/metrics`)).text()).toContain("jobpilot_request_seconds");
  expect((await fetch(`${address}/health`)).status).toBe(503);
  await stopMetrics();
  expect((await app.inject({ method: "GET", url: "/metrics", headers: { host: "localhost:4100" } })).statusCode).toBe(404);
});

it("works on while Loki is stopped", async () => {
  await loki.stop();
  await queue(await addJob("lever/2"));
  await until(2, "ready"); // every question was answered before
});
