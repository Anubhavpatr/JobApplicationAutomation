import { emptyProfile, SettingsSchema, type ApplicationDetail, type ApplicationState } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { extractText, getDocumentProxy } from "unpdf";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { startTestForms } from "../../../tests/test-form/server.ts";
import { createServer } from "../src/app/server.ts";
import { pool, query } from "../src/database/postgres/connection.ts";
import { qdrant } from "../src/database/qdrant/connection.ts";
import * as applications from "../src/features/applications/applications.repository.ts";
import { startApplicationWorkers } from "../src/workers/application-workers.ts";
import { startFakeAi } from "./support/fake-ai.ts";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
vi.mock("../src/integrations/embeddings/embeddings.ts", () => ({
  EMBEDDING_SIZE: 384,
  embed: async (texts: string[]) => texts.map((text) => {
    const vector = new Array(384).fill(0.001);
    for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) vector[[...word].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 384, 7)] += 1;
    return vector;
  }),
}));

let app: FastifyInstance;
let ai: Awaited<ReturnType<typeof startFakeAi>>;
let forms: Awaited<ReturnType<typeof startTestForms>>;
let stopWorkers: (() => Promise<void>) | undefined;

const profile = {
  facts: { ...emptyProfile().facts, fullName: "Asha Rao", email: "asha@example.com", phone: "+61 400 000 000", city: "Melbourne", country: "Australia" },
  resume: {
    ...emptyProfile().resume, summary: "Backend engineer who likes payments.", skills: ["Java", "SQL"],
    experience: [{ id: "a", company: "Example Bank", title: "Engineer", location: "Pune", start: "2022", end: "", bullets: ["Built payment services in Java for 40 stores", "Wrote SQL reports"] }],
  },
};
const sentence = (text: string, about = "applicant") => ({ text, about });
const written = (change: object = {}) => ({
  summary: "Engineer who likes payments.", skills: ["SQL", "Java"], projects: [],
  roles: [{ number: 1, bullets: [{ source: 2, text: "Created SQL reports" }, { source: 1, text: "Built Java payment services for 40 stores" }] }],
  letter: [{ sentences: [sentence("I built payment services in Java at Example Bank.")] }, { sentences: [sentence("This job is about Java.", "job")] }], ...change,
});

/** Answers each kind of request the way a careful AI would. */
function carefulAi(change: { documents?: object; resumeAnswers?: (question: string) => object | undefined } = {}) {
  ai.answerWith((request) => {
    const { messages } = JSON.parse(request);
    const all = JSON.stringify(messages);
    const input: string = messages.at(-1).content;
    if (all.includes("You write a resume and a cover letter")) return { text: JSON.stringify(written(change.documents)) };
    if (all.includes("You write a cover letter")) return { text: JSON.stringify({ letter: written().letter }) };
    if (all.includes("You draft answers")) return { text: JSON.stringify({ drafts: [{ number: 1, sentences: [sentence("I built payment services in Java.")] }] }) };
    if (all.includes("numbered list of separate questions")) {
      const questions: { number: number; question: string }[] = JSON.parse(input.slice(input.lastIndexOf("[{\"number\"")));
      return { text: JSON.stringify({ answers: questions.map(({ number, question }) => ({ number, answer: change.resumeAnswers?.(question) ?? { stated: false, values: [], evidence: "" } })) }) };
    }
    return { text: JSON.stringify({ same: true }) };
  });
}

beforeAll(async () => {
  [ai, forms, app] = await Promise.all([startFakeAi(), startTestForms(), createServer()]);
  await app.ready();
});
beforeEach(async () => {
  ai.reset(); forms.submissions.length = 0;
  await query("truncate settings, provider_keys, profile, sources, jobs, applications, questions restart identity cascade");
  await query("update work set paused = false");
  if ((await qdrant.collectionExists("test_questions")).exists) await qdrant.deleteCollection("test_questions");
  await configure();
  await call("PUT", "/profile", profile);
  carefulAi();
});
afterEach(async () => {
  await stopWorkers?.(); stopWorkers = undefined;
  expect(forms.submissions).toEqual([]); // preparing never sends a form
});
afterAll(async () => { await app.close(); await Promise.all([ai.stop(), forms.stop()]); await pool.end(); });

async function call(method: "GET" | "PUT" | "POST" | "DELETE", url: string, body?: object) {
  const response = await app.inject({ method, url: `/api${url}`, headers: { host: "localhost:4100" }, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, body: response.headers["content-type"]?.includes("json") ? response.json() : response.rawPayload };
}
const configure = (change: object = {}) => call("PUT", "/settings", SettingsSchema.parse({ provider: "custom", customBaseUrl: ai.url, models: { custom: "fake" }, reuseAiAnswers: false, ...change }));
async function addJob(form: string, { company = `Company ${form}`, place = "AU.07.2158177", description = "Java and Kubernetes", score = 50 } = {}): Promise<number> {
  const [source] = await query<{ id: number }>("insert into sources(board, company_id, company) values ('lever', $1, $1) on conflict (board, company_id) do update set enabled = true returning id::int", [company]);
  const [{ id }] = await query<{ id: number }>(`insert into jobs(source_id, external_id, title, title_words, location, place_keys, remote, url, form_url, description, score, missing_skills)
    values ($1, $2, 'Engineer', '{engineer}', 'Melbourne', $3, false, 'https://example.com', $4, $5, $6, '{Kubernetes}') returning id::int`, [source.id, `${form}-${Math.random()}`, place ? [place] : [], `${forms.url}/${form}`, description, score]);
  return id;
}
const queue = async (...jobIds: number[]) => (await call("POST", "/applications", { jobIds })).body;
const detail = async (id: number): Promise<ApplicationDetail> => (await call("GET", `/applications/${id}`)).body;
/** Waits for a state. Gives up at once if the application failed instead. */
const until = (id: number, state: ApplicationState) => vi.waitUntil(async () => {
  const application = await detail(id);
  if (application.state === "failed" && state !== "failed") throw new Error(`Application ${id} failed: ${application.note}`);
  return application.state === state && application;
}, { timeout: 75_000, interval: 100 }) as Promise<ApplicationDetail>;
const start = async () => { stopWorkers = await startApplicationWorkers(); };
const questions = async () => (await call("GET", "/questions")).body;
async function answerAll(answers: Record<string, string>) {
  for (const { id, text } of (await questions()).open) {
    const found = Object.entries(answers).find(([part]) => text.includes(part));
    if (!found) throw new Error(`No answer in this test for: ${text}`);
    expect((await call("PUT", `/questions/${id}`, { values: [found[1]] })).status).toBe(200);
  }
}
const pdfText = async (id: number, file: "resume" | "letter") => (await extractText(await getDocumentProxy(new Uint8Array((await call("GET", `/applications/${id}/files/${file}`)).body)), { mergePages: true })).text;
const lever = { "Notice period": "4 weeks", sponsorship: "No" };

it("asks once, and one answer releases every application that waits for it", async () => {
  await queue(await addJob("lever/1"), await addJob("lever/2"), await addJob("lever/3"));
  await start();
  await Promise.all([1, 2, 3].map((id) => until(id, "needs_answers")));
  const { open } = await questions();
  expect(open).toHaveLength(2);
  expect(open.find(({ text }: { text: string }) => text === "Notice period")).toMatchObject({ waiting: 3, options: ["2 weeks", "4 weeks"], appliesTo: "Everywhere" });
  expect(open.find(({ text }: { text: string }) => text.includes("sponsorship"))).toMatchObject({ waiting: 3, appliesTo: "Australia" });
  await answerAll(lever);
  const [first] = await Promise.all([1, 2, 3].map((id) => until(id, "ready")));
  expect(first.answers).toEqual(expect.arrayContaining([
    { key: "full name", values: ["Asha Rao"], source: "profile" }, { key: "notice period", values: ["4 weeks"], source: "saved" }, { key: "do you need visa sponsorship?", values: ["No"], source: "saved" },
    { key: "linkedin url", values: [], source: "blank" }, expect.objectContaining({ key: "add a cover letter or anything else you want to share.", source: "cover_letter" }),
  ]));
  expect(first.formProblems).toEqual([]);
  expect((await questions()).open).toEqual([]);
  expect((await call("GET", "/applications/1/files/screenshot")).body.subarray(0, 2).toString("hex")).toBe("ffd8");

  // Another country is another question, even though the words are the same.
  await queue(await addJob("lever/4", { place: "US.CA.5391959" }));
  await until(4, "needs_answers");
  expect((await questions()).open).toMatchObject([{ appliesTo: "United States", waiting: 1 }]);
});

it("gives every application its own documents, without anything invented", async () => {
  carefulAi({ documents: { skills: ["Kubernetes", "SQL"], roles: [{ number: 1, bullets: [{ source: 1, text: "Led Kubernetes payment services for 900 stores" }, { source: 2, text: "Created SQL reports" }] }] } });
  await queue(await addJob("lever/1"));
  await configure({ workers: 1 });
  await start();
  const first = await until(1, "needs_answers");
  expect(first.resumeNotes.join(" ")).toMatch(/Kubernetes/);
  carefulAi({ documents: { summary: "Backend engineer who likes SQL." } });
  await queue(await addJob("lever/2"));
  await until(2, "needs_answers");
  const [one, two, letter] = await Promise.all([pdfText(1, "resume"), pdfText(2, "resume"), pdfText(1, "letter")]);
  expect(one).toContain("Built payment services in Java for 40 stores");
  expect(one).toContain("Example Bank");
  expect(one).not.toMatch(/Kubernetes|900/);
  expect(two).toContain("Backend engineer who likes SQL.");
  expect(letter).toContain("Dear Hiring Team");
  expect(letter).toContain("Asha Rao");
  expect((await call("GET", "/profile")).body.profile).toEqual(profile);
  expect(JSON.stringify(ai.received)).not.toMatch(/asha@example|400 000 000/); // contact details are not needed
});

it("asks the user to correct a letter that still claims too much after a second try", async () => {
  const bad = { letter: [{ sentences: [sentence("I have run Kubernetes for years.", "job")] }] };
  carefulAi({ documents: bad });
  await queue(await addJob("lever/1"));
  await start();
  expect(await until(1, "needs_answers")).toMatchObject({ letterProblems: [] }); // the second letter was fine
  ai.answerWith((request) => ({ text: JSON.stringify(request.includes("numbered list") ? { answers: [] } : written(bad)) }));
  await queue(await addJob("lever/2"));
  expect((await until(2, "needs_answers")).letterProblems[0]).toContain("Kubernetes");
});

it("uses the letter where the form takes text, and writes drafts only for open questions", async () => {
  await queue(await addJob("greenhouse/1?letter=text"), await addJob("greenhouse/2?letter=none"), await addJob("greenhouse/3?letter=file"));
  await start();
  await Promise.all([1, 2, 3].map((id) => until(id, "needs_answers")));
  await answerAll({ authorised: "Yes", hear: "Job Board", Privacy: "Yes" });
  const [text, none, file] = await Promise.all([1, 2, 3].map((id) => until(id, "ready")));
  expect([text, none, file].flatMap(({ formProblems }) => formProblems)).toEqual([]);
  const letterFields = ({ fields }: ApplicationDetail) => fields.filter(({ label }) => /cover letter/i.test(label)).map(({ kind }) => kind);
  expect(text.answers).toContainEqual(expect.objectContaining({ source: "cover_letter", values: [text.coverLetter] }));
  expect([text, none, file].map(letterFields)).toEqual([["textarea"], [], ["cover_letter"]]);
  expect([none, file].every(({ answers }) => answers.every(({ source }) => source !== "cover_letter"))).toBe(true);
  expect(file.answers).toContainEqual({ key: "what excites you about this job?", source: "draft", values: ["I built payment services in Java."] });
});

it("accepts an answer from the resume only with a real quote, and suggests it otherwise", async () => {
  carefulAi({ resumeAnswers: (question) => (question.includes("tools") ? { stated: true, values: ["Jira"], evidence: "Used Jira daily" } : undefined) });
  await queue(await addJob("lever/1"));
  await start();
  await until(1, "needs_answers");
  await answerAll(lever);
  expect((await until(1, "ready")).answers).toContainEqual({ key: "which tools have you used?", values: [], source: "blank" });
  carefulAi({ resumeAnswers: (question) => (question.includes("tools") ? { stated: true, values: ["Excel"], evidence: "Wrote SQL reports" } : undefined) });
  await queue(await addJob("lever/2"));
  expect((await until(2, "ready")).answers).toContainEqual({ key: "which tools have you used?", values: ["Excel"], source: "resume", evidence: "Wrote SQL reports" });
  const asked = JSON.stringify(ai.received.filter(({ body }) => JSON.stringify(body).includes("numbered list")).map(({ body }) => body.messages.at(-1)));
  expect(asked).not.toMatch(/sponsorship|Notice period/);
});

it("answers a question that only appears after another one", async () => {
  await queue(await addJob("ashby/1"));
  await start();
  await until(1, "needs_answers");
  await answerAll({ sponsorship: "Yes", certify: "Yes" });
  await vi.waitFor(async () => expect((await questions()).open).toMatchObject([{ text: "Which visa do you hold?" }]), { timeout: 30_000 });
  await answerAll({ "Which visa": "485" });
  expect((await until(1, "ready")).answers).toContainEqual({ key: "which visa do you hold?", values: ["485"], source: "saved" });
});

it("queues the best jobs, once each and within the limit for a company", async () => {
  const same = [90, 80, 70, 60].map((score) => addJob("lever/1", { company: "Acme", score }));
  await Promise.all(same); await addJob("lever/1", { company: "Beta", score: 65 }); await addJob("lever/1", { company: "Low", score: 10 });
  await call("PUT", "/search", { titles: [], places: [], excludedWords: [], remoteOnly: false, includeUnplacedRemote: false, maxAgeDays: 0 });
  const fingerprint = (await import("../src/features/profile/profile.service.ts")).getMasterResume();
  await query("update jobs set scored_for = $1", [(await fingerprint)!.fingerprint]);
  expect((await call("POST", "/applications", { best: 10, minScore: 50 })).body).toEqual({ queued: 4, overCompanyLimit: 1, notAvailable: 0 });
  expect((await call("POST", "/applications", { best: 10, minScore: 50 })).body).toEqual({ queued: 0, overCompanyLimit: 1, notAvailable: 0 });
  const [{ id }] = await query<{ id: number }>("select job_id::int id from applications limit 1");
  expect(await queue(id)).toEqual({ queued: 0, overCompanyLimit: 0, notAvailable: 1 });
  expect((await call("GET", "/jobs")).body.jobs.filter(({ applicationState }: { applicationState: string | null }) => applicationState === "queued")).toHaveLength(4);

  // Many workers asking at once never get the same application, nor two of one company.
  const claimed = (await Promise.all(Array.from({ length: 12 }, () => applications.claimNext()))).filter((id) => id !== undefined);
  expect(new Set(claimed).size).toBe(claimed.length);
  const [{ most }] = await query<{ most: number }>("select max(count)::int most from (select count(*) from applications a join jobs j on j.id = a.job_id where state = 'preparing' group by source_id) x");
  expect(most).toBe(1);
});

it("continues after a crash, but not forever", async () => {
  await queue(await addJob("lever/1"), await addJob("lever/2"));
  await query("update applications set state = 'preparing', attempts = id * 2 - 1"); // the second was tried three times
  await start();
  await until(1, "needs_answers");
  await until(2, "failed");
  expect((await call("POST", "/applications/2/retry")).status).toBe(200);
  await until(2, "needs_answers");
  expect((await call("POST", "/applications/2/retry")).status).toBe(409);
  expect((await call("POST", "/applications/2/skip")).body.state).toBe("skipped");
  expect((await questions()).open.every(({ waiting }: { waiting: number }) => waiting === 1)).toBe(true);
});

it("pauses, and waits as a whole when the AI provider refuses everything", async () => {
  await call("PUT", "/applications/work", { paused: true });
  await queue(await addJob("lever/1"), await addJob("nowhere/1"));
  await start();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect((await call("GET", "/applications/work")).body).toMatchObject({ paused: true, counts: { queued: 2, preparing: 0 } });
  ai.answerWith(() => ({ status: 401 }));
  const silent = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await call("PUT", "/applications/work", { paused: false });
  expect((await until(2, "failed")).note).toMatch(/application form/);
  await vi.waitFor(async () => expect((await call("GET", "/applications/work")).body).toMatchObject({ waitingFor: expect.stringMatching(/API key/), counts: { queued: 1 } }), { timeout: 20_000 });
  carefulAi();
  await configure(); // as if the user entered a new key
  await until(1, "needs_answers");
  expect((await call("GET", "/applications/work")).body.waitingFor).toBeNull();
  silent.mockRestore();
});

it("lets the user change and delete saved answers, and add a skill that is true", async () => {
  await queue(await addJob("lever/1"));
  await start();
  await until(1, "needs_answers");
  const { open } = await questions();
  const notice = open.find(({ text }: { text: string }) => text === "Notice period").id;
  expect((await call("PUT", `/questions/${notice}`, { values: ["3 weeks"] })).status).toBe(400);
  await answerAll(lever);
  await until(1, "ready");
  expect((await call("PUT", `/questions/${notice}`, { values: ["2 weeks"] })).body.saved).toContainEqual(expect.objectContaining({ id: notice, answer: ["2 weeks"] }));
  expect((await detail(1)).answers).toContainEqual({ key: "notice period", values: ["4 weeks"], source: "saved" }); // already prepared
  expect((await call("DELETE", `/questions/${notice}`)).body.saved).toHaveLength(1);
  expect((await call("POST", "/profile/skills", { skill: "Kubernetes" })).body.profile.resume.skills).toEqual(["Java", "SQL", "Kubernetes"]);
  expect((await call("GET", "/applications/1/files/other")).status).toBe(400);
  expect((await call("GET", "/applications/99/files/resume")).status).toBe(404);
});
