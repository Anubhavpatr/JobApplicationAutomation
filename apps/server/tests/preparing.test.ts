import type { ApplicationDetail } from "@jobpilot/contracts";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { query } from "../src/database/postgres/connection.ts";
import { findSavedAnswer } from "../src/features/questions/questions.service.ts";
import { getMasterResume } from "../src/features/profile/profile.service.ts";
import { takeDue } from "../src/features/steps/steps.service.ts";
import { PASSWORD } from "./support/accounts.ts";
import { addJob, ai, answerAll, call, carefulAi, close, configure, detail, forms, lever, pdfText, profile, questions, queue, reset, sentence, start, stop, until, user, written } from "./support/bench.ts";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));

beforeEach(reset);
afterEach(async () => {
  await stop();
  expect(forms.submissions).toEqual([]); // preparing never sends a form
});
afterAll(close);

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
    { key: "full name", values: ["Asha Rao"], source: "profile" }, { key: "notice period", values: ["4 weeks"], source: "saved", questionId: expect.any(Number) }, { key: "do you need visa sponsorship?", values: ["No"], source: "saved", questionId: expect.any(Number) },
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
  expect((await until(1, "ready")).answers).toContainEqual({ key: "which visa do you hold?", values: ["485"], source: "saved", questionId: expect.any(Number) });
});

it("uses a similar saved answer only when the AI confirms that both questions mean the same", async () => {
  const [{ id }] = await query<{ id: number }>(`insert into questions(user_id, wording, scope, options, applies_to, text, help, kind, multiple, max_length, suggestion)
    values (1, 'do you have commercial experience with java and spring boot', 'everywhere', '[]', 'Everywhere', 'Do you have commercial experience with Java and Spring Boot?', '', 'text', false, 0, '') returning id::int`);
  expect((await call("PUT", `/questions/${id}`, { values: ["Yes"] })).status).toBe(200);
  const label = "How much commercial experience do you have with Java and Spring Boot?";
  const find = () => findSavedAnswer(user.id, { key: "q", label, help: "", kind: "text", required: true, options: [], multiple: false }, { company: "Acme", placeKeys: [] }, []);
  ai.answerWith(() => ({ text: JSON.stringify({ same: false }) }));
  expect(await find()).toBeUndefined();
  ai.answerWith(() => ({ text: JSON.stringify({ same: true }) }));
  expect(await find()).toMatchObject({ values: ["Yes"], source: "similar", questionId: expect.any(Number) });
});

it("asks the same follow-up once for each question it belongs to", async () => {
  await queue(await addJob("lever/1?followups=1"));
  await start();
  await until(1, "needs_answers");
  const explained = { "Have you led a team? If yes, please explain": "At the bank", "Have you worked abroad? If yes, please explain": "In Pune" };
  expect((await questions()).open.map(({ text }: { text: string }) => text)).toEqual(expect.arrayContaining(Object.keys(explained)));
  await answerAll({ ...lever, ...explained, "led a team": "Yes", "worked abroad": "Yes" });
  const { answers } = await until(1, "ready");
  expect(answers.filter(({ key }) => key.startsWith("if yes")).map(({ values }) => values)).toEqual([["At the bank"], ["In Pune"]]);
});

it("queues the best jobs, once each and within the limit for a company", async () => {
  const same = [90, 80, 70, 60].map((score) => addJob("lever/1", { company: "Acme", score }));
  await Promise.all(same); await addJob("lever/1", { company: "Beta", score: 65 }); await addJob("lever/1", { company: "Low", score: 10 });
  await call("PUT", "/search", { titles: [], places: [], excludedWords: [], remoteOnly: false, includeUnplacedRemote: false, maxAgeDays: 0 });
  const fingerprint = getMasterResume(user.id);
  await query("update job_scores set scored_for = $1", [(await fingerprint)!.fingerprint]);
  expect((await call("POST", "/applications", { best: 10, minScore: 50 })).body).toEqual({ queued: 4, overCompanyLimit: 1, notAvailable: 0 });
  expect((await call("POST", "/applications", { best: 10, minScore: 50 })).body).toEqual({ queued: 0, overCompanyLimit: 1, notAvailable: 0 });
  const [{ id }] = await query<{ id: number }>("select job_id::int id from applications limit 1");
  expect(await queue(id)).toEqual({ queued: 0, overCompanyLimit: 0, notAvailable: 1 });
  expect((await call("GET", "/jobs")).body.jobs.filter(({ applicationState }: { applicationState: string | null }) => applicationState === "queued")).toHaveLength(4);

  // Many workers asking at once never get the same application, nor two of one company.
  const taken = (await Promise.all(Array.from({ length: 12 }, () => takeDue("forms")))).flat().map(({ id }) => id);
  expect(new Set(taken).size).toBe(taken.length);
  const [{ most }] = await query<{ most: number }>("select max(count)::int most from (select count(*) from applications a join jobs j on j.id = a.job_id join steps s on s.application_id = a.id where s.sent_at is not null group by source_id) x");
  expect(most).toBe(1);
});

it("continues after a crash, but not forever", async () => {
  await queue(await addJob("lever/1"), await addJob("lever/2"));
  await query("update applications set state = 'preparing'"); // as if the computer had been switched off
  await query("update steps set status = 'processing', sent_at = now(), claim = gen_random_uuid(), claimed_until = now() - interval '1 second', attempts = id * 2 + 1"); // the second was tried five times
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
  await call("PUT", "/settings/keys/custom", { key: "a-new-key", password: PASSWORD });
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
  expect((await detail(1)).answers).toContainEqual({ key: "notice period", values: ["4 weeks"], source: "saved", questionId: expect.any(Number) }); // already prepared
  expect((await call("DELETE", `/questions/${notice}`)).body.saved).toHaveLength(1);
  expect((await call("POST", "/profile/skills", { skill: "Kubernetes" })).body.profile.resume.skills).toEqual(["Java", "SQL", "Kubernetes"]);
  expect((await call("GET", "/applications/1/files/other")).status).toBe(400);
  expect((await call("GET", "/applications/99/files/resume")).status).toBe(404);
});
