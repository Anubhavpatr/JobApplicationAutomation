import { emptyProfile, SettingsSchema, type ApplicationDetail, type ApplicationState } from "@jobpilot/contracts";
import { extractText, getDocumentProxy } from "unpdf";
import { expect, vi } from "vitest";
import { startTestForms } from "../../../../tests/test-form/server.ts";
import { createServer } from "../../src/app/server.ts";
import { environment } from "../../src/config/environment.ts";
import { pool, query } from "../../src/database/postgres/connection.ts";
import { qdrant } from "../../src/database/qdrant/connection.ts";
import { startApplicationWorkers } from "../../src/workers/application-workers.ts";
import { startFakeAi } from "./fake-ai.ts";

/** Everything needed to run applications from start to end: the backend, an imitated AI and the local test forms. */
export const [ai, forms, app] = await Promise.all([startFakeAi(), startTestForms(), createServer()]);
await app.ready();
let stopWorkers: (() => Promise<void>) | undefined;

export const profile = {
  facts: { ...emptyProfile().facts, fullName: "Asha Rao", email: "asha@example.com", phone: "+61 400 000 000", city: "Melbourne", country: "Australia" },
  resume: {
    ...emptyProfile().resume, summary: "Backend engineer who likes payments.", skills: ["Java", "SQL"],
    experience: [{ id: "a", company: "Example Bank", title: "Engineer", location: "Pune", start: "2022", end: "", bullets: ["Built payment services in Java for 40 stores", "Wrote SQL reports"] }],
  },
};
export const sentence = (text: string, about = "applicant") => ({ text, about });
export const written = (change: object = {}) => ({
  summary: "Engineer who likes payments.", skills: ["SQL", "Java"], projects: [],
  roles: [{ number: 1, bullets: [{ source: 2, text: "Created SQL reports" }, { source: 1, text: "Built Java payment services for 40 stores" }] }],
  letter: [{ sentences: [sentence("I built payment services in Java at Example Bank.")] }, { sentences: [sentence("This job is about Java.", "job")] }], ...change,
});

/** Answers each kind of request the way a careful AI would. */
export function carefulAi(change: { documents?: object; letter?: object[]; resumeAnswers?: (question: string) => object | undefined } = {}) {
  ai.answerWith((request) => {
    const { messages } = JSON.parse(request);
    const all = JSON.stringify(messages);
    const input: string = messages.at(-1).content;
    if (all.includes("You write a resume and a cover letter")) return { text: JSON.stringify(written(change.documents)) };
    if (all.includes("You write a cover letter")) return { text: JSON.stringify({ letter: change.letter ?? written().letter }) };
    if (all.includes("You draft answers")) return { text: JSON.stringify({ drafts: [{ number: 1, sentences: [sentence("I built payment services in Java.")] }] }) };
    if (all.includes("numbered list of separate questions")) {
      const questions: { number: number; question: string }[] = JSON.parse(input.slice(input.lastIndexOf("[{\"number\"")));
      return { text: JSON.stringify({ answers: questions.map(({ number, question }) => ({ number, answer: change.resumeAnswers?.(question) ?? { stated: false, values: [], evidence: "" } })) }) };
    }
    return { text: JSON.stringify({ same: true }) };
  });
}

export async function reset() {
  ai.reset(); forms.submissions.length = 0;
  await query("truncate settings, provider_keys, profile, sources, jobs, applications, questions restart identity cascade");
  await query("update work set paused = false");
  if ((await qdrant.collectionExists(`${environment.vectorPrefix}questions`)).exists) await qdrant.deleteCollection(`${environment.vectorPrefix}questions`);
  await configure();
  await call("PUT", "/profile", profile);
  carefulAi();
}
export const start = async () => { stopWorkers = await startApplicationWorkers(); };
export async function stop() { await stopWorkers?.(); stopWorkers = undefined; }
export async function close() { await app.close(); await Promise.all([ai.stop(), forms.stop()]); await pool.end(); }

export async function call(method: "GET" | "PUT" | "POST" | "DELETE", url: string, body?: object) {
  const response = await app.inject({ method, url: `/api${url}`, headers: { host: `localhost:${environment.port}` }, ...(body ? { payload: body } : {}) });
  return { status: response.statusCode, body: response.headers["content-type"]?.includes("json") ? response.json() : response.rawPayload };
}
export const configure = (change: object = {}) => call("PUT", "/settings", SettingsSchema.parse({ provider: "custom", customBaseUrl: ai.url, models: { custom: "fake" }, reuseAiAnswers: false, ...change }));
export async function addJob(form: string, { company = `Company ${form}`, place = "AU.07.2158177", description = "Java and Kubernetes", score = 50 } = {}): Promise<number> {
  const [source] = await query<{ id: number }>("insert into sources(board, company_id, company) values ('lever', $1, $1) on conflict (board, company_id) do update set enabled = true returning id::int", [company]);
  const [{ id }] = await query<{ id: number }>(`insert into jobs(source_id, external_id, title, title_words, location, place_keys, remote, url, form_url, description, score, missing_skills)
    values ($1, $2, 'Engineer', '{engineer}', 'Melbourne', $3, false, 'https://example.com', $4, $5, $6, '{Kubernetes}') returning id::int`, [source.id, `${form}-${Math.random()}`, place ? [place] : [], `${forms.url}/${form}`, description, score]);
  return id;
}
export const queue = async (...jobIds: number[]) => (await call("POST", "/applications", { jobIds })).body;
export const detail = async (id: number): Promise<ApplicationDetail> => (await call("GET", `/applications/${id}`)).body;
/** Waits for a state. Gives up at once if the application failed instead. */
export const until = (id: number, state: ApplicationState) => vi.waitUntil(async () => {
  const application = await detail(id);
  if (application.state === "failed" && state !== "failed") throw new Error(`Application ${id} failed: ${application.note}`);
  return application.state === state && application;
}, { timeout: 75_000, interval: 100 }) as Promise<ApplicationDetail>;
export const questions = async () => (await call("GET", "/questions")).body;
export async function answerAll(answers: Record<string, string>) {
  for (const { id, text } of (await questions()).open) {
    const found = Object.entries(answers).find(([part]) => text.includes(part));
    if (!found) throw new Error(`No answer in this test for: ${text}`);
    expect((await call("PUT", `/questions/${id}`, { values: [found[1]] })).status).toBe(200);
  }
}
export const pdfText = async (id: number, file: "resume" | "letter") => (await extractText(await getDocumentProxy(new Uint8Array((await call("GET", `/applications/${id}/files/${file}`)).body)), { mergePages: true })).text;
export const lever = { "Notice period": "4 weeks", sponsorship: "No" };
