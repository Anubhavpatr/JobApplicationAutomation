import { existsSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createServer } from "../src/app/server.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { connectRedis, disconnectRedis } from "../src/database/redis/connection.ts";
import { similarQuestions, saveQuestionVectors } from "../src/database/qdrant/saved-questions.ts";
import { findExact, store } from "../src/features/ai/stored-answers.ts";
import { documentPath, saveFile } from "../src/features/documents/documents.service.ts";
import { addTestAccount, PASSWORD, removeAccounts, type TestAccount } from "./support/accounts.ts";
import { startFakeMailServer } from "./support/fake-mail-server.ts";
import { runWaitingSteps } from "./support/run-step.ts";

vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));
let app: FastifyInstance;
let mail: Awaited<ReturnType<typeof startFakeMailServer>>;
let admin: TestAccount;
beforeAll(async () => { mail = await startFakeMailServer("secure"); await connectRedis(); app = await createServer(); await app.ready(); });
beforeEach(async () => {
  await removeAccounts();
  mail.received.length = 0;
  admin = await addTestAccount("Root", "admin");
  await as(admin)("PUT", "/admin/email", { settings: { host: "localhost", port: mail.port, connection: "secure", sender: "jobpilot@example.com", username: "" } });
});
afterAll(async () => { await app.close(); await mail.stop(); disconnectRedis(); await pool.end(); });

const HOST = { host: "localhost:4100" };
const as = (account?: { headers: Record<string, string> }) => async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object) => {
  const response = await app.inject({ method, url: `/api${url}`, headers: account?.headers ?? HOST, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, body: response.json(), cookie: response.cookies[0] };
};
const visitor = as();
const NEW = "seven quiet lamps glow";
const ASHA = { name: "Asha", email: "asha@example.com" };
const signIn = async (password: string, email = ASHA.email) => {
  const { status, body, cookie } = await visitor("POST", "/sign-in", { name: email, password });
  return { status, body, at: as({ headers: { ...HOST, cookie: `${cookie?.name}=${cookie?.value}` } }) };
};
const add = async (body: object) => (await as(admin)("POST", "/admin/users", { ...ASHA, ...body })).body;
/** Sends what waits, and gives the texts. */
async function emails(id: number) { mail.received.length = 0; await runWaitingSteps(id); return mail.received.map(({ to, text }) => ({ to, text })); }
const tokenIn = (text: string) => text.match(/#\/(?:password|email)\/([\w-]+)/)![1];

it("adds a user with an emailed link, which works once", async () => {
  const { account, password, link } = await add({ way: "email link" });
  expect([password, link, account.hasPassword, account.checksEmail]).toEqual([null, null, false, true]);
  const [{ to, text }] = await emails(account.id);
  expect([to, text]).toEqual([ASHA.email, expect.stringContaining("http://localhost:4100/#/password/")]);
  expect((await visitor("POST", "/password/set", { token: tokenIn(text), password: "password1234" })).body.error).toMatch(/common/); // the link still works after that
  expect((await visitor("POST", "/password/set", { token: tokenIn(text), password: NEW })).status).toBe(200);
  expect((await visitor("POST", "/password/set", { token: tokenIn(text), password: PASSWORD })).status).toBe(410);
  expect((await signIn(NEW)).body.next).toBeNull();
  expect(JSON.stringify(await query("select * from one_time_links"))).not.toContain(tokenIn(text));
});

it("adds a user with an emailed temporary password, replaced through a link because the email check is on", async () => {
  const { account } = await add({ way: "email password" });
  const [{ text }] = await emails(account.id);
  const password = text.match(/^(\w{4}(?:-\w{4}){3})\r?$/m)![1];
  const { body, at } = await signIn(password);
  expect(body).toMatchObject({ next: "password", checksEmail: true });
  expect((await at("PUT", "/me/password", { password: NEW })).status).toBe(403);
  await visitor("POST", "/password/link", { email: ASHA.email });
  await visitor("POST", "/password/set", { token: tokenIn((await emails(account.id))[0].text), password: NEW });
  expect((await signIn(NEW)).body.next).toBeNull();
});

it("adds a user without email, showing a link or password once", async () => {
  const shown = await add({ way: "show link", checksEmail: false });
  expect((await visitor("POST", "/password/set", { token: tokenIn(shown.link), password: NEW })).status).toBe(200);
  expect((await signIn(NEW)).body.next).toBeNull();
  const second = await add({ name: "Ben", email: "ben@example.com", way: "show password", checksEmail: false });
  const { at } = await signIn(second.password, "ben@example.com");
  expect((await at("PUT", "/me/password", { password: NEW })).status).toBe(200);
  expect(mail.received).toEqual([]);
});

it("refuses email ways while there is no mail server, and creates nothing", async () => {
  await as(admin)("DELETE", "/admin/email");
  expect((await as(admin)("POST", "/admin/users", { ...ASHA, way: "email link" })).status).toBe(409);
  expect(await query("select 1 from accounts where role = 'user'")).toEqual([]);
});

it("answers the same for every address that asks for a link, and sends one only where the email check is on", async () => {
  const { account } = await add({ way: "show password", checksEmail: true });
  const known = await visitor("POST", "/password/link", { email: ASHA.email });
  const unknown = await visitor("POST", "/password/link", { email: "nobody@example.com" });
  expect([known.status, known.body]).toEqual([unknown.status, unknown.body]);
  expect(await emails(account.id)).toHaveLength(1);
  await as(admin)("PUT", `/admin/users/${account.id}/email-check`, { checksEmail: false });
  expect((await emails(account.id))[0].text).toMatch(/with your current one/); // is told about it
  await query("update accounts set password_is_temporary = false");
  await visitor("POST", "/password/link", { email: ASHA.email });
  expect(await emails(account.id)).toEqual([]);
});

it("ends links after an hour, and after the account changed", async () => {
  const { account } = await add({ way: "email link" });
  const link = async () => { await visitor("POST", "/password/link", { email: ASHA.email }); return tokenIn((await emails(account.id)).at(-1)!.text); };
  const use = async (token: string) => (await visitor("POST", "/password/set", { token, password: NEW })).status;
  const first = await link();
  await query("update one_time_links set expires_at = now()");
  expect(await use(first)).toBe(410);
  const second = await link();
  await as(admin)("PUT", `/admin/users/${account.id}`, { name: "Asha", email: "asha.new@example.com" });
  expect(await use(second)).toBe(410);
});

it("changes an own email address only after its link was opened, and tells the old address", async () => {
  const asha = await addTestAccount();
  const change = await as(asha)("PUT", "/me/email", { email: "new@example.com", password: PASSWORD });
  expect(change.body.email).toBe(ASHA.email);
  const [{ to, text }] = await emails(asha.id);
  expect(to).toBe("new@example.com");
  expect((await visitor("POST", "/password/set", { token: tokenIn(text), password: NEW })).status).toBe(410); // only for the address
  expect((await visitor("POST", "/email/confirm", { token: tokenIn(text) })).status).toBe(200);
  expect((await as(asha)("GET", "/me")).body.email).toBe("new@example.com");
  expect(await emails(asha.id)).toEqual([{ to: ASHA.email, text: expect.stringContaining("another email address") }]);
});

it("deletes an account with everything it has, everywhere", async () => {
  const [asha, ben] = [await addTestAccount(), await addTestAccount("Ben")];
  await query("insert into sources(id, board, company_id, company) overriding system value values (900, 'lever', 'deleted', 'Example') on conflict do nothing");
  const [{ id: job }] = await query<{ id: number }>("insert into jobs(source_id, external_id, title, title_words, location, url, form_url, remote, description, place_keys) values (900, gen_random_uuid(), 'Engineer', '{engineer}', '', 'https://example.com', 'https://example.com', false, '', '{}') returning id::int");
  const applications = [];
  for (const { id } of [asha, ben]) applications.push((await query<{ id: number }>("insert into applications(user_id, job_id, state) values ($1, $2, 'submitting') returning id::int", [id, job]))[0].id);
  for (const id of applications) await saveFile(id, "resume", Buffer.from("pdf"));
  const vector = new Array(384).fill(0.1);
  await saveQuestionVectors([asha, ben].map(({ id }, index) => ({ id: 900 + index, userId: id, scope: "general", vector })));
  for (const { id } of [asha, ben]) await store(id, "key", "answer");

  expect((await as(admin)("POST", `/admin/users/${asha.id}/delete`, { password: "wrong" })).status).toBe(403);
  expect((await as(admin)("POST", `/admin/users/${asha.id}/delete`, { password: PASSWORD })).status).toBe(409); // one is on its way to the employer
  await query("update applications set state = 'submitted'");
  expect((await as(admin)("POST", `/admin/users/${asha.id}/delete`, { password: PASSWORD })).status).toBe(200);
  expect((await as(asha)("GET", "/me")).status).toBe(401);
  await query("update steps set user_id = $1 where kind = 'delete_account_data'", [ben.id]); // lets the helper find them
  await runWaitingSteps(ben.id);
  await runWaitingSteps(ben.id); // twice does no harm

  expect(applications.map((id) => existsSync(documentPath(id, "resume")))).toEqual([false, true]);
  expect([await similarQuestions(asha.id, vector, "general", 0.5), await similarQuestions(ben.id, vector, "general", 0.5)]).toEqual([[], [901]]);
  expect([await findExact(asha.id, "key"), await findExact(ben.id, "key")]).toEqual([undefined, "answer"]);
  expect(await query("select user_id::int as id from applications")).toEqual([{ id: ben.id }]);
  await query("delete from applications");
  await query("delete from sources where id = 900");
});

it("lets users delete themselves with their password, but keeps the last admin", async () => {
  const asha = await addTestAccount();
  expect((await as(asha)("POST", "/me/delete", { password: "wrong" })).status).toBe(403);
  expect((await as(asha)("POST", "/me/delete", { password: PASSWORD })).status).toBe(200);
  expect((await signIn(PASSWORD)).status).toBe(401);
  expect((await as(admin)("POST", "/me/delete", { password: PASSWORD })).status).toBe(409);
});

it("shows the admin what happened, page by page and by kind", async () => {
  const asha = await addTestAccount();
  await as(admin)("PUT", `/admin/users/${asha.id}/state`, { enabled: false });
  const { body } = await as(admin)("GET", "/admin/activity");
  expect(body.activity[0]).toMatchObject({ kind: "account disabled", account: "Root", about: "Asha" });
  expect((await as(admin)("GET", "/admin/activity?kind=account%20disabled")).body.total).toBe(1);
  expect((await as(admin)("GET", "/admin/activity?page=9")).body.activity).toEqual([]);
});
