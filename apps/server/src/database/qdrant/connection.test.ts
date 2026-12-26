import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";

let calls = 0;
let broken = 0;
const server = createServer((request, response) => {
  calls++;
  if (calls <= broken) return void request.socket.destroy();
  response.writeHead(broken === -1 ? 500 : 200, { "content-type": "application/json" });
  response.end(JSON.stringify({ result: { exists: true }, status: "ok", time: 0 }));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
vi.stubEnv("QDRANT_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
const { qdrant } = await import("./connection.ts");
afterEach(() => { calls = 0; });

it("tries again when the connection breaks, but not forever, and not after an answer", async () => {
  broken = 2;
  expect(await qdrant.collectionExists("any")).toEqual({ exists: true });
  expect(calls).toBe(3);
  calls = 0; broken = 9;
  await expect(qdrant.collectionExists("any")).rejects.toThrow("fetch failed");
  expect(calls).toBe(3);
  calls = 0; broken = -1;
  await expect(qdrant.collectionExists("any")).rejects.toThrow();
  expect(calls).toBe(1);
});
