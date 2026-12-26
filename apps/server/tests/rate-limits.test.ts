import type { FastifyInstance } from "fastify";
import { afterAll, beforeEach, expect, it } from "vitest";
import { createServer } from "../src/app/server.ts";
import { environment } from "../src/config/environment.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { addTestAccount, PASSWORD, removeAccounts, type TestAccount } from "./support/accounts.ts";

// Redis is not connected in this file, so nothing here depends on it.
let app: FastifyInstance | undefined;
let asha: TestAccount;
beforeEach(async () => { await app?.close(); await removeAccounts(); asha = await addTestAccount(); });
afterAll(async () => { await app?.close(); await pool.end(); });

async function start(limits: Partial<typeof environment.limits> = {}) {
  environment.limits = { visitorsPerMinute: 10_000, usersPerMinute: 10_000, aiPerMinute: 10_000, ...limits };
  app = await createServer();
  await app.ready();
}
const call = async (method: "GET" | "POST", url: string, { body, address = "10.0.0.1", headers = { host: "localhost:4100" } }: { body?: object; address?: string; headers?: Record<string, string> } = {}) => {
  const response = await app!.inject({ method, url: `/api${url}`, headers, remoteAddress: address, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, error: response.json().error as string | undefined, wait: response.headers["retry-after"] };
};
const signIn = (password: string, address?: string, name = asha.email) => call("POST", "/sign-in", { body: { name, password }, address });

it("limits visitors per network address, also for endpoints that refuse them", async () => {
  await start({ visitorsPerMinute: 3 });
  const statuses = [];
  for (const url of ["/health", "/applications", "/admin/users", "/applications", "/health"]) statuses.push((await call("GET", url)).status);
  expect(statuses).toEqual([200, 401, 401, 429, 429]);
  expect(await call("GET", "/health")).toMatchObject({ error: expect.stringMatching(/Try again in \d+ seconds/), wait: expect.anything() });
  expect((await call("GET", "/health", { address: "10.0.0.2" })).status).toBe(200);
  expect((await call("GET", "/me", { headers: asha.headers })).status).toBe(200); // signed in, so counted separately
});

it("limits each user, and requests that use the AI more strictly", async () => {
  await start({ usersPerMinute: 5, aiPerMinute: 2 });
  const ben = await addTestAccount("Ben");
  const suggest = async (account = asha) => (await call("POST", "/search/suggestions", { headers: account.headers })).status;
  expect([await suggest(), await suggest(), await suggest()]).toEqual([409, 409, 429]); // 409: no provider is set up here
  expect((await call("GET", "/me", { headers: asha.headers })).status).toBe(200);
  expect(await suggest(ben)).toBe(409);
  await call("GET", "/me", { headers: asha.headers });
  expect((await call("GET", "/me", { headers: asha.headers })).status).toBe(429);
});

it("slows down wrong sign-ins from one address, while the real user gets in from another", async () => {
  await start();
  for (let attempt = 0; attempt < 5; attempt++) expect((await signIn("wrong")).status).toBe(401);
  expect(await signIn("wrong")).toMatchObject({ status: 429, error: expect.stringMatching(/15 minutes/) });
  expect((await signIn(PASSWORD)).status).toBe(429); // guessing right does not help now
  expect((await signIn(PASSWORD, "10.0.0.9")).status).toBe(200);
  for (let attempt = 0; attempt < 5; attempt++) await signIn("wrong", undefined, "nobody@example.com");
  expect((await signIn("wrong", undefined, "nobody@example.com")).status).toBe(429); // the same for an account that does not exist
  await query("update sign_in_attempts set blocked_until = now() - interval '5 seconds'");
  expect((await signIn("wrong")).status).toBe(401);
  expect((await signIn("wrong")).error).toMatch(/30 minutes/);
});

it("counts attempts made at the same moment", async () => {
  await start();
  const statuses = (await Promise.all(Array.from({ length: 12 }, () => signIn("wrong")))).map(({ status }) => status);
  expect(statuses.filter((status) => status === 401)).toHaveLength(5);
});

it("allows three password links an hour, whether or not the account exists", async () => {
  await start();
  for (const email of [asha.email, "nobody@example.com"]) {
    const statuses = [];
    for (let request = 0; request < 4; request++) statuses.push((await call("POST", "/password/link", { body: { email }, address: `10.0.1.${request}` })).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
  }
});

it("limits guessing the code that connects the extension", async () => {
  await start();
  const statuses = [];
  for (let attempt = 0; attempt < 6; attempt++) statuses.push((await call("POST", "/extension/connect", { body: { code: `WRNG-000${attempt}` } })).status);
  expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
});
