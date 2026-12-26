import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createServer } from "../src/app/server.ts";
import { environment } from "../src/config/environment.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { sendEmail } from "../src/integrations/email/smtp.ts";
import { addTestAccount, removeAccounts, type TestAccount } from "./support/accounts.ts";
import { startFakeMailServer } from "./support/fake-mail-server.ts";
import { runWaitingSteps } from "./support/run-step.ts";

type MailServer = Awaited<ReturnType<typeof startFakeMailServer>>;
let app: FastifyInstance;
let secure: MailServer, standard: MailServer, plain: MailServer;
let admin: TestAccount;
beforeAll(async () => {
  [secure, standard, plain] = await Promise.all((["secure", "standard", "plain"] as const).map(startFakeMailServer));
  app = await createServer();
  await app.ready();
});
beforeEach(async () => { await removeAccounts(); await query("delete from email_settings"); for (const { received } of [secure, standard, plain]) received.length = 0; admin = await addTestAccount("Root", "admin"); });
afterAll(async () => { await app.close(); await Promise.all([secure, standard, plain].map((server) => server.stop())); await pool.end(); });

const call = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object) => {
  const response = await app.inject({ method, url: `/api/admin${url}`, headers: admin.headers, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, body: response.json() };
};
const settings = (port: number, connection: "secure" | "standard", host = "localhost") => ({ host, port, connection, sender: "jobpilot@example.com", username: "mailer" });
const save = (server: MailServer, connection: "secure" | "standard", host?: string, password: string | undefined = "mail secret") => call("PUT", "/email", { settings: settings(server.port, connection, host), password });

it("sends a test email through secure SMTP and through SMTP that switches to encryption", async () => {
  for (const [server, connection] of [[secure, "secure"], [standard, "standard"]] as const) {
    expect((await save(server, connection)).body).toMatchObject({ source: "saved", hasPassword: true });
    expect((await call("POST", "/email/test", { to: "asha@example.com" })).status).toBe(200);
    expect(server.received).toEqual([{ to: "asha@example.com", text: expect.stringContaining("This is a test email"), encrypted: true, user: "mailer" }]);
  }
});

it("never sends anything unencrypted, except to a server on this computer", async () => {
  await save(plain, "standard", "127.0.0.2");
  const refused = await call("POST", "/email/test", { to: "asha@example.com" });
  expect([refused.status, refused.body.error]).toEqual([502, expect.stringMatching(/encrypted/)]);
  expect(plain.received).toEqual([]);
  await save(plain, "standard");
  expect((await call("POST", "/email/test", { to: "asha@example.com" })).status).toBe(200);
  expect(plain.received).toHaveLength(1);
});

it("does not trust a certificate that nobody vouches for", async () => {
  await expect(sendEmail({ ...settings(secure.port, "secure", "127.0.0.2"), password: "mail secret" }, { to: "a@example.com", subject: "x", text: "x" })).rejects.toThrow(/encrypted/);
  expect(secure.received).toEqual([]);
});

it("stores the mail password encrypted, never shows it, and never sends it to another server", async () => {
  await save(secure, "secure");
  const { body } = await call("GET", "/email");
  expect(JSON.stringify([body, await query("select * from email_settings")])).not.toContain("mail secret");
  expect((await call("PUT", "/email", { settings: { ...settings(secure.port, "secure"), sender: "other@example.com" } })).body.hasPassword).toBe(true); // stays
  const moved = await call("PUT", "/email", { settings: settings(secure.port, "secure", "mail.example.com") });
  expect([moved.status, moved.body.error]).toEqual([400, expect.stringMatching(/password again/)]);
});

it("uses the details from .env while none are saved", async () => {
  expect((await call("GET", "/email")).body).toEqual({ source: "none", settings: null, hasPassword: false });
  expect((await call("POST", "/email/test", { to: "asha@example.com" })).status).toBe(409);
  const before = environment.smtp;
  environment.smtp = { ...settings(standard.port, "standard"), password: "mail secret" };
  expect((await call("GET", "/email")).body).toMatchObject({ source: "environment", hasPassword: true });
  expect((await call("POST", "/email/test", { to: "asha@example.com" })).status).toBe(200);
  await save(secure, "secure");
  expect((await call("DELETE", "/email")).body.source).toBe("environment");
  environment.smtp = before;
});

it("explains a wrong mail password, and repeats an email with a new link that replaces the first", async () => {
  await save(secure, "secure", undefined, "wrong");
  expect((await call("POST", "/email/test", { to: "asha@example.com" })).body.error).toMatch(/username or password/);

  await save(secure, "secure");
  const { account } = (await call("POST", "/users", { name: "Asha", email: "asha@example.com", way: "email link" })).body;
  const [step] = await query<{ id: number; input: unknown }>("select id::int, input from steps where kind = 'send_email'");
  expect(step.input).toEqual({ kind: "invitation" }); // no link in the queue
  secure.refuse(1);
  await expect(runWaitingSteps(account.id)).rejects.toThrow(/refused/);
  await query("update steps set status = 'pending', claim = null where id = $1", [step.id]);
  await runWaitingSteps(account.id);
  await query("update steps set status = 'pending' , input = '{\"kind\": \"invitation\"}' where id = $1", [step.id]); // as if the program had stopped after sending
  await runWaitingSteps(account.id);
  const links = secure.received.map(({ text }) => text.match(/#\/password\/([\w-]+)/)![1]);
  expect(links).toHaveLength(2);
  const use = (token: string) => app.inject({ method: "POST", url: "/api/password/set", headers: { host: "localhost:4100" }, payload: { token, password: "seven quiet lamps glow" } });
  expect((await use(links[0])).statusCode).toBe(410);
  expect((await use(links[1])).statusCode).toBe(200);
  expect(JSON.stringify(await query("select * from steps"))).not.toContain(links[1]);
});
