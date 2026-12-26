import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createServer } from "../src/app/server.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { startSession } from "../src/features/accounts/sessions.service.ts";
import { addTestAccount, removeAccounts, type TestAccount } from "./support/accounts.ts";

// Every endpoint that exists is tried, so a new one is covered without changing this file.
let app: FastifyInstance;
let user: TestAccount;
let admin: TestAccount;
beforeAll(async () => {
  await removeAccounts();
  [user, admin] = [await addTestAccount("Asha"), await addTestAccount("Root", "admin")];
  app = await createServer();
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); });

const endpoints = () => app.endpoints.filter(({ url }) => url.startsWith("/api"));
const name = ({ method, url }: { method: string; url: string }) => `${method} ${url}`;
async function statuses(which: ReturnType<typeof endpoints>, headers: () => Promise<Record<string, string>>) {
  const found: Record<string, number> = {};
  for (const endpoint of which) {
    const url = endpoint.url.replace(":provider", "groq").replace(":file", "resume").replace(/:\w+/g, "1");
    found[name(endpoint)] = (await app.inject({ method: endpoint.method as "GET", url, headers: { host: "localhost:4100", ...(await headers()) } })).statusCode;
  }
  return found;
}
const all = (which: ReturnType<typeof endpoints>, status: number) => Object.fromEntries(which.map((endpoint) => [name(endpoint), status]));
const fresh = (id: number, kind?: "extension") => async () => ({ authorization: `Bearer ${await startSession(id, kind)}` });

it("knows every endpoint, and only a few are public", () => {
  expect(endpoints().length).toBeGreaterThan(50);
  expect(endpoints().filter(({ access, method }) => access === "public" && method !== "HEAD").map(name).sort()).toEqual(["GET /api/health", "POST /api/email/confirm", "POST /api/extension/connect", "POST /api/password/link", "POST /api/password/set", "POST /api/payment-messages", "POST /api/sign-in"]);
  for (const { url, access } of endpoints()) expect(access === "admin", url).toBe(url.startsWith("/api/admin/"));
});

it("refuses visitors everywhere else, also with a made-up session", async () => {
  const closed = endpoints().filter(({ access }) => access !== "public");
  expect(await statuses(closed, async () => ({}))).toEqual(all(closed, 401));
  expect(await statuses(closed, async () => ({ cookie: "jobpilot_session=made-up" }))).toEqual(all(closed, 401));
});

it("refuses users in the admin area, and admins where personal data is", async () => {
  const [adminOnly, userOnly] = (["admin", "user"] as const).map((access) => endpoints().filter((endpoint) => endpoint.access === access));
  expect(adminOnly.length).toBeGreaterThan(5);
  expect(await statuses(adminOnly, fresh(user.id))).toEqual(all(adminOnly, 403));
  expect(await statuses(userOnly, fresh(admin.id))).toEqual(all(userOnly, 403));
  expect((await query("select 1 from activity where kind = 'access refused'")).length).toBeGreaterThan(50);
});

it("refuses the extension everywhere except where it is needed", async () => {
  const which = endpoints().filter(({ access, url }) => access !== "public" && url !== "/api/ws");
  const open = Object.entries(await statuses(which, fresh(user.id, "extension"))).filter(([, status]) => status !== 403).map(([endpoint]) => endpoint).filter((endpoint) => !endpoint.startsWith("HEAD")).sort();
  expect(open).toEqual(["GET /api/applications", "GET /api/applications/work", "GET /api/extension/form", "GET /api/extension/match", "GET /api/questions", "PUT /api/applications/:id/outcome"]);
});

it("refuses everyone who has not finished signing in, and everyone who is disabled", async () => {
  const which = endpoints().filter(({ access }) => access === "user");
  await query("update accounts set password_is_temporary = true where id = $1", [user.id]);
  expect(await statuses(which, fresh(user.id))).toEqual(all(which, 403));
  await query("update accounts set password_is_temporary = false, state = 'disabled' where id = $1", [user.id]);
  expect(await statuses(which, fresh(user.id))).toEqual(all(which, 401));
  await query("update accounts set state = 'active' where id = $1", [user.id]);
});

it("lets the right account in", async () => {
  const reading = (access: string) => endpoints().filter((endpoint) => endpoint.access === access && endpoint.method === "GET" && endpoint.url !== "/api/ws");
  for (const status of Object.values(await statuses([...reading("user"), ...reading("account")], fresh(user.id)))) expect([200, 400, 404, 409]).toContain(status);
  for (const status of Object.values(await statuses([...reading("admin"), ...reading("account")], fresh(admin.id)))) expect([200, 400, 404]).toContain(status);
});
