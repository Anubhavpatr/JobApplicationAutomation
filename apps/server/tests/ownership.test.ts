import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { emptyProfile, SearchPreferencesSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createServer } from "../src/app/server.ts";
import { environment } from "../src/config/environment.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { documentPath } from "../src/features/documents/documents.service.ts";
import { claimNext } from "../src/features/applications/applications.service.ts";
import { startPreparing } from "../src/features/applications/preparing.service.ts";
import { takeDue } from "../src/features/steps/steps.service.ts";
import { publish } from "../src/live-updates/live-updates.ts";
import { addTestAccount, PASSWORD, removeAccounts, type TestAccount } from "./support/accounts.ts";

vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));

let app: FastifyInstance;
let asha: TestAccount;
let ben: TestAccount;
let admin: TestAccount;
let job: number;
let application: number;
let question: number;

async function call(as: TestAccount, method: "GET" | "PUT" | "POST" | "DELETE", url: string, body?: object) {
  const response = await app.inject({ method, url: `/api${url}`, headers: { ...as.headers, host: `localhost:${environment.port}` }, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, raw: response.payload, body: response.headers["content-type"]?.toString().includes("json") ? response.json() : undefined };
}

beforeAll(async () => {
  await query("truncate sources, jobs restart identity cascade");
  await removeAccounts();
  [asha, ben, admin] = [await addTestAccount("Asha"), await addTestAccount("Ben"), await addTestAccount("Root", "admin")];
  app = await createServer();
  await app.listen({ port: 0, host: "127.0.0.1" });
  environment.port = (app.server.address() as AddressInfo).port;
  await query("insert into sources(board, company_id, company) values ('lever', 'one', 'One')");
  [{ id: job }] = await query<{ id: number }>(`insert into jobs(source_id, external_id, title, title_words, location, url, form_url, remote, description, place_keys)
    values (1, 'a', 'Engineer', '{engineer}', 'Pune', 'https://example.com', 'https://example.com/apply', false, 'Java', '{}') returning id::int`);
  const profile = emptyProfile();
  await call(asha, "PUT", "/profile", { ...profile, facts: { ...profile.facts, fullName: "Asha Secret" } });
  await call(asha, "PUT", "/search", SearchPreferencesSchema.parse({ places: [], titles: ["Secret title"] }));
  await call(ben, "PUT", "/search", SearchPreferencesSchema.parse({ places: [] }));
  await call(asha, "PUT", "/settings/keys/groq", { key: "secret-key", password: PASSWORD });
  await query("insert into job_scores(user_id, job_id, score, matched_skills, missing_skills, scored_for) values ($1, $2, 0.9, '{Secret}', '{}', 'print')", [asha.id, job]);
  [{ id: application }] = await query<{ id: number }>("insert into applications(user_id, job_id, state, cover_letter, answers) values ($1, $2, 'ready', 'Secret letter', '[]') returning id::int", [asha.id, job]);
  [{ id: question }] = await query<{ id: number }>("insert into questions(user_id, wording, scope, options, applies_to, text, help, kind, multiple, max_length) values ($1, 'secret question', '', '[]', '', 'Secret question', '', 'text', false, 0) returning id::int", [asha.id]);
  await query("insert into application_questions(user_id, application_id, question_id) values ($1, $2, $3)", [asha.id, application, question]);
  const file = documentPath(application, "resume");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, "Secret file");
});
afterAll(async () => { await app.close(); await pool.end(); });

it("shows another user nothing of it in any list", async () => {
  for (const url of ["/profile", "/search", "/settings", "/jobs", `/jobs/${job}`, "/jobs/places", "/applications", "/applications/work", "/questions", "/extension/connections", "/sources", "/ai/reuse", `/extension/match?url=${encodeURIComponent("https://example.com/apply")}`]) {
    const reply = await call(ben, "GET", url);
    expect(reply.status, url).toBe(200);
    expect(reply.raw, url).not.toMatch(/secret/i);
  }
  expect((await call(ben, "GET", "/applications")).body.total).toBe(0);
  expect((await call(ben, "GET", "/jobs")).body.jobs[0]).toMatchObject({ applicationId: null, score: null });
  expect((await call(ben, "GET", "/settings")).body.keys.groq).toBe("none");
  expect((await call(asha, "GET", "/applications")).body.total).toBe(1);
  expect((await call(asha, "GET", `/applications/${application}/files/resume`)).raw).toBe("Secret file");
});

it("answers as if another user's records did not exist, and changes nothing", async () => {
  const before = await query("select state, updated_at from applications");
  const { updatedAt } = (await call(asha, "GET", `/applications/${application}`)).body;
  const tries: [("GET" | "PUT" | "POST" | "DELETE"), string, object?][] = [
    ["GET", `/applications/${application}`], ...["resume", "letter", "screenshot"].map((file) => ["GET", `/applications/${application}/files/${file}`] as ["GET", string]),
    ["POST", `/applications/${application}/skip`], ["POST", `/applications/${application}/retry`], ["POST", `/applications/${application}/approve`, { updatedAt }],
    ["PUT", `/applications/${application}/outcome`, { submitted: true, confirmedBySite: false }],
    ["PUT", `/questions/${question}`, { values: ["Mine"] }], ["DELETE", `/questions/${question}`],
  ];
  const missing = (url: string) => url.replace(`/${application}`, "/999999");
  for (const [method, url, body] of tries) {
    const [theirs, none] = [await call(ben, method, url, body), await call(ben, method, missing(url), body)];
    // Only the number of each request differs.
    const text = ({ raw }: { raw: string }) => raw.replace(/"trace":"\w+"/, "");
    expect([theirs.status, text(theirs)], `${method} ${url}`).toEqual([404, text(none)]);
  }
  expect(await query("select state, updated_at from applications")).toEqual(before);
  expect(await query("select 1 from questions where answer is not null")).toEqual([]);
});

it("shows an admin counts only", async () => {
  const list = await call(admin, "GET", "/admin/users");
  expect(list.body.accounts.find(({ id }: { id: number }) => id === asha.id)).toMatchObject({ applications: 1 });
  expect(list.raw).not.toMatch(/secret/i);
});

it("sends live updates only to the account they concern", async () => {
  const heard: string[] = [];
  const sockets = await Promise.all([asha, ben].map(async (account, index) => {
    const socket = new WebSocket(`ws://localhost:${environment.port}/api/ws`, { protocols: ["jobpilot", `jobpilot-token.${account.token}`], headers: { origin: `http://localhost:${environment.port}` } } as never);
    socket.onmessage = ({ data }) => heard.push(`${index ? "Ben" : "Asha"}: ${JSON.parse(String(data)).what}`);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    return socket;
  }));
  publish({ type: "changed", what: "questions" }, asha.id);
  publish({ type: "changed", what: "jobs" }, null);
  await vi.waitFor(() => expect(heard.toSorted()).toEqual(["Asha: jobs", "Asha: questions", "Ben: jobs"]));
  for (const socket of sockets) socket.close();
});

it("lets the database itself refuse mixed owners, owners who are admins, and a second application for one job", async () => {
  await expect(query("insert into applications(user_id, job_id) values ($1, $2)", [admin.id, job])).rejects.toThrow(/Only a user account/);
  await expect(query("insert into applications(user_id, job_id) values ($1, $2)", [asha.id, job])).rejects.toThrow(/once_per_user_and_job/);
  const [{ id: bens }] = await query<{ id: number }>("insert into applications(user_id, job_id) values ($1, $2) returning id::int", [ben.id, job]); // but each user can have one
  for (const [owner, link] of [[ben.id, bens], [asha.id, bens], [ben.id, application]]) { // Ben's application cannot wait for Asha's question, whoever is named as the owner
    await expect(query("insert into application_questions(user_id, application_id, question_id) values ($1, $2, $3)", [owner, link, question])).rejects.toThrow(/foreign key|duplicate/);
  }
});

it("does no work for paused or disabled users, and takes turns between the others", async () => {
  await query("delete from applications");
  await query(`insert into sources(board, company_id, company) select 'lever', 's' || n, 'Company ' || n from generate_series(1, 6) n`);
  await query(`insert into jobs(source_id, external_id, title, title_words, location, url, form_url, remote, description, place_keys) select id, 'x', 'Engineer', '{engineer}', 'Pune', 'https://example.com', 'https://example.com', false, 'Java', '{}' from sources where company_id like 's%'`);
  await query("insert into applications(user_id, job_id) select $1, id from jobs where external_id = 'x'", [asha.id]);
  await query("insert into applications(user_id, job_id) select $1, id from jobs where external_id = 'x'", [ben.id]);
  for (const user of [asha, ben]) await startPreparing(user.id, (await query<{ id: number }>("select id::int from applications where user_id = $1 order by id", [user.id])).map(({ id }) => id));
  const ownersOf = async (steps: { id: number }[]) => (await query<{ user: number }>("select user_id::int as user from steps where id = any($1)", [steps.map(({ id }) => id)])).map(({ user }) => user).toSorted();
  expect(await ownersOf(await takeDue("forms"))).toEqual([asha.id, asha.id, ben.id, ben.id]); // four places by default
  await query("update steps set sent_at = null, status = 'done' where sent_at is not null");
  await query("update accounts set state = 'disabled' where id = $1", [asha.id]);
  await call(ben, "PUT", "/applications/work", { paused: true });
  expect(await takeDue("forms")).toEqual([]);
  await query("update accounts set state = 'active' where id = $1", [asha.id]);
  expect(await ownersOf(await takeDue("forms"))).toEqual(Array(4).fill(asha.id));

  // Sending takes the same places, and has the same rules.
  await query("delete from steps");
  await query("update applications set state = 'approved'");
  expect((await claimNext(1))?.userId).toBe(asha.id);
  expect(await claimNext(1)).toBeUndefined();
  await query("update accounts set state = 'disabled' where id = $1", [asha.id]);
  expect(await claimNext(9)).toBeUndefined();
});
