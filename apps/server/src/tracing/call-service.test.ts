import { afterEach, expect, it, vi } from "vitest";
import { pool } from "../database/postgres/connection.ts";
import { inTransaction } from "../database/postgres/transaction.ts";
import { callService, fetchFrom } from "./call-service.ts";
import { traced } from "./context.ts";
import { registry } from "./metrics.ts";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); registry.resetMetrics(); });
async function measured() {
  const { values } = await registry.getSingleMetric("jobpilot_call_seconds")!.get();
  return (values as { metricName?: string; labels: { outcome: string }; value: number }[])
    .filter(({ metricName }) => metricName?.endsWith("_count")).map(({ labels, value }) => [labels.outcome, value]);
}
const call = { service: "test", operation: "try" };

it("measures each outcome", async () => {
  expect(await callService(call, async () => 5)).toBe(5);
  await callService(call, async () => new Response("", { status: 429 }));
  await callService(call, async () => new Response("", { status: 503 }));
  await expect(callService(call, async () => { throw new Error("broken"); })).rejects.toThrow("broken");
  expect(Object.fromEntries(await measured())).toEqual({ ok: 1, refused: 1, failed: 2 });
});

it("ends a call that takes too long", async () => {
  const slow = (signal: AbortSignal) => new Promise((_, reject) => { signal.addEventListener("abort", () => reject(signal.reason)); });
  await expect(callService({ ...call, timeoutMs: 20 }, slow)).rejects.toThrow(/timeout/i);
  expect(await measured()).toEqual([["timeout", 1]]);
});

it("passes the tracing number on only where it is wanted", async () => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => new Response("ok"));
  vi.stubGlobal("fetch", send);
  await traced({ trace: "abc" }, () => fetchFrom({ ...call, passTrace: true }, "https://example.com", { headers: { accept: "text/plain" } }));
  expect(Object.fromEntries(new Headers(send.mock.calls[0][1].headers))).toEqual({ accept: "text/plain", "x-request-id": "abc" });
  await traced({}, () => fetchFrom(call, "https://example.com"));
  expect(new Headers(send.mock.calls[1][1].headers).has("x-request-id")).toBe(false);
});

it("refuses to call while a transaction is open", async () => {
  vi.spyOn(pool, "connect").mockImplementation((async () => ({ query: async () => ({ rows: [] }), release: () => undefined })) as never);
  const task = vi.fn(async () => 1);
  await expect(inTransaction(() => callService(call, task))).rejects.toThrow(/inside a transaction/);
  expect(task).not.toHaveBeenCalled();
});
