import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { query } from "../src/database/postgres/connection.ts";
import { addTestAccount } from "./support/accounts.ts";
import { addJob, ai, answerAll, call, carefulAi, close, configure, detail, queue, questions, reset, start, stop, until, user } from "./support/bench.ts";

vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));
vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
beforeEach(reset);
afterEach(stop);
afterAll(close);

const reply = (change: object = {}) => ({ text: JSON.stringify({ sentences: [{ text: "I built payment services in Java.", about: "applicant" }], options: [], evidence: "Built payment services in Java", missing: "", ...change }) });
const helping = (answer: (request: string) => ReturnType<typeof reply> = () => reply()) => carefulAi({ other: (request) => (request.includes("You help an applicant") ? answer(request) : undefined) });
const helpRequests = () => ai.received.map(({ body }) => JSON.stringify(body)).filter((body) => body?.includes("You help an applicant"));

const addQuestion = async (text: string, change: object = {}) => {
  const q = { kind: "textarea", options: [], maxLength: 0, ...change } as { kind: string; options: string[]; maxLength: number };
  return (await query<{ id: number }>(`with added as (insert into questions(user_id, wording, scope, options, applies_to, text, help, kind, multiple, max_length, suggestion) values ($1, lower($2), 'everywhere', $3, 'Everywhere', $2, '', $4, false, $5, '') returning id),
    linked as (insert into application_questions(user_id, application_id, question_id) select $1, a.id, added.id from added, (select id from applications where user_id = $1 order by id limit 1) a) select id::int from added`, [user.id, text, JSON.stringify(q.options), q.kind, q.maxLength]))[0].id;
};
/** An application that waits for answers, without running any of its steps. */
async function waiting() {
  await queue(await addJob("lever"));
  await query("delete from steps");
  await query("update applications set state = 'needs_answers'");
}
const help = (id: number, body: object = {}) => call("POST", `/questions/${id}/help`, body);

it("suggests, changes and compares answers, keeps every version, and saves nothing by itself", async () => {
  await waiting();
  helping();
  const id = await addQuestion("Tell us about a project you are proud of");
  const first = await help(id);
  expect(first).toMatchObject({ status: 200, body: { versions: [{ values: ["I built payment services in Java."], evidence: "Built payment services in Java", missing: "", problems: [], model: "fake", switched: false }] } });

  helping(() => reply({ sentences: [{ text: "I built payment services.", about: "applicant" }] }));
  const shorter = await help(id, { change: "shorter", from: first.body.versions[0].id });
  expect(shorter.body.versions.map(({ values, change }: any) => [values[0], change])).toEqual([["I built payment services.", "shorter"], ["I built payment services in Java.", null]]);
  expect(helpRequests().at(-1)).toMatch(/clearly shorter.*your earlier answer/s);

  // Another model for this answer only.
  await help(id, { model: { provider: "custom", model: "other" } });
  expect(ai.received.at(-1)!.body.model).toBe("other");
  expect((await call("GET", `/questions/${id}/help`)).body.versions[0]).toMatchObject({ model: "other" });
  expect((await call("GET", "/settings")).body.settings.models.custom).toBe("fake");

  expect((await questions()).open.find((q: any) => q.id === id)).toMatchObject({ answer: null, helpAllowed: true });
  await call("PUT", `/questions/${id}`, { values: ["My own words"] });
  expect((await call("GET", `/questions/${id}/help`)).body.versions).toEqual([]);
});

it("asks for a missing fact, and takes what the user says as true", async () => {
  await waiting();
  const id = await addQuestion("Describe your experience with Kubernetes");
  helping(() => reply({ sentences: [], evidence: "", missing: "Have you used Kubernetes?" }));
  expect((await help(id)).body.versions[0]).toMatchObject({ values: [], missing: "Have you used Kubernetes?" });

  // Claims without support are written once more, and marked if they stay.
  const claim = { sentences: [{ text: "I ran Kubernetes for 40 clusters.", about: "applicant" }], evidence: "ran Kubernetes for 40 clusters" };
  helping(() => reply(claim));
  const before = helpRequests().length;
  expect((await help(id)).body.versions[0]).toMatchObject({ evidence: "", problems: [expect.stringMatching(/Kubernetes/)] });
  expect(helpRequests().length - before).toBe(2);

  const told = await help(id, { wish: "I ran Kubernetes for 40 clusters at home" });
  expect(told.body.versions[0]).toMatchObject({ values: ["I ran Kubernetes for 40 clusters."], problems: [] });
});

it("never asks the AI about questions reserved for the user, and hides those of others", async () => {
  await waiting();
  helping();
  const reserved = await addQuestion("Do you need visa sponsorship?");
  expect((await questions()).open.find((q: any) => q.id === reserved).helpAllowed).toBe(false);
  expect(await help(reserved)).toMatchObject({ status: 409, body: { error: expect.stringMatching(/Only you/) } });
  const mine = await addQuestion("Why do you like testing?");
  const ben = await addTestAccount("Ben");
  for (const method of ["GET", "POST"] as const) expect((await call(method, `/questions/${mine}/help`, method === "POST" ? {} : undefined, ben)).status).toBe(404);
  expect(helpRequests()).toEqual([]);
});

it("offers only options of the form, and tells when a text is too long", async () => {
  await waiting();
  const choice = await addQuestion("Which language do you like?", { kind: "radio", options: ["Java", "Go"] });
  helping(() => reply({ sentences: [], options: ["Java"] }));
  expect((await help(choice)).body.versions[0]).toMatchObject({ values: ["Java"], problems: [] });
  helping(() => reply({ sentences: [], options: ["Rust"] }));
  expect((await help(choice)).body.versions[0]).toMatchObject({ values: [], problems: [expect.stringMatching(/options/)] });
  const short = await addQuestion("Describe yourself", { maxLength: 10 });
  helping();
  expect((await help(short)).body.versions[0].problems).toEqual([expect.stringMatching(/longer than the 10/)]);
});

it("suggests answers for all open questions as steps, each only once", async () => {
  await waiting();
  helping();
  const ids = [await addQuestion("Tell us about a project"), await addQuestion("Describe your last role"), await addQuestion("What is your salary expectation?")];
  expect((await call("POST", "/questions/help-all")).body).toEqual({ questions: 2 });
  expect((await call("POST", "/questions/help-all")).body).toEqual({ questions: 0 }); // already on their way
  await start();
  await vi.waitUntil(async () => (await query("select 1 from steps where status = 'done'")).length === 2, { timeout: 60_000, interval: 200 });
  expect(await Promise.all(ids.map(async (id) => (await call("GET", `/questions/${id}/help`)).body.versions.length))).toEqual([1, 1, 0]);
});

it("helps with an answer during review, from the resume of that application", async () => {
  helping();
  const id = 1;
  await queue(await addJob("lever"));
  await start();
  await until(id, "needs_answers");
  await answerAll({ "Notice period": "4 weeks", sponsorship: "No" });
  const { fields, noHelpFor, updatedAt } = await until(id, "ready");
  const field = fields.find(({ key, kind }) => !noHelpFor.includes(key) && kind === "textarea") ?? fields.find(({ key, options }) => !noHelpFor.includes(key) && !options.length)!;
  const suggested = await call("POST", `/applications/${id}/help`, { key: field.key, change: "different" });
  expect(suggested).toMatchObject({ status: 200, body: { versions: [{ values: ["I built payment services in Java."] }] } });
  expect((await detail(id)).updatedAt).toBe(updatedAt); // nothing changed
  expect((await call("POST", `/applications/${id}/help`, { key: noHelpFor[0] })).status).toBe(409);
  const ben = await addTestAccount("Ben");
  await configure({}, ben);
  expect((await call("POST", `/applications/${id}/help`, { key: field.key }, ben)).status).toBe(404);
});
