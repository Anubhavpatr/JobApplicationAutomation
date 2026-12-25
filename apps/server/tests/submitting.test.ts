import type { ApplicationState } from "@jobpilot/contracts";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { query } from "../src/database/postgres/connection.ts";
import { addJob, ai, answerAll, call, carefulAi, close, detail, forms, lever, pdfText, queue, reset, sentence, start, stop, until, written } from "./support/bench.ts";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));

beforeEach(reset);
afterEach(stop);
afterAll(close);

const ANSWERS = { ...lever, authorised: "Yes", hear: "Job Board", Privacy: "Yes" };
/** Prepares applications for the given forms up to review. */
async function prepare(...addresses: string[]) {
  const jobs = [];
  for (const address of addresses) jobs.push(await addJob(address));
  await queue(...jobs);
  await start();
  const ids = addresses.map((_, index) => index + 1);
  await Promise.all(ids.map((id) => until(id, "needs_answers")));
  await answerAll(ANSWERS);
  await Promise.all(ids.map((id) => until(id, "ready")));
}
const approve = async (id: number) => call("POST", `/applications/${id}/approve`, { updatedAt: (await detail(id)).updatedAt });
const edit = async (id: number, path: "answer" | "letter", change: object) => call("PUT", `/applications/${id}/${path}`, { updatedAt: (await detail(id)).updatedAt, ...change });
const sentFor = (job: string) => forms.submissions.filter((submission) => submission.job === job);
const useForm = (id: number, address: string) => query("update jobs set form_url = $2 where id = (select job_id from applications where id = $1)", [id, `${forms.url}/${address}`]);

it("sends exactly what was approved, only after approval, and once", async () => {
  await prepare("lever/one?after=page", "greenhouse/two?letter=file", "greenhouse/three?letter=text", "greenhouse/four?letter=none");
  expect(forms.submissions).toEqual([]);
  for (const id of [1, 2, 3, 4]) expect((await approve(id)).status).toBe(200);
  await Promise.all([1, 2, 3, 4].map((id) => until(id, "submitted")));
  expect(forms.submissions).toHaveLength(4);
  expect(sentFor("one")[0].answers).toMatchObject({ resume: "Asha Rao - Resume.pdf", name: "Asha Rao", email: "asha@example.com", "cards[1][field0]": "4", "cards[1][field1]": "No" });
  const letter = (await detail(3)).coverLetter;
  expect(sentFor("two")[0].answers).toMatchObject({ "First Name": "Asha", "Resume/CV": "Asha Rao - Resume.pdf", "Cover Letter": "Asha Rao - Cover letter.pdf", "What excites you about this job?": "I built payment services in Java." });
  expect(sentFor("three")[0].answers["Cover letter"]).toBe(letter);
  expect(JSON.stringify(sentFor("four"))).not.toMatch(/Dear Hiring Team|Cover letter\.pdf/);
  expect((await approve(1)).status).toBe(409);
  expect((await call("POST", "/applications/1/skip")).status).toBe(409);
});

it("refuses to approve a version the user has not seen", async () => {
  await prepare("lever/one");
  const { updatedAt } = await detail(1);
  expect((await edit(1, "answer", { key: "notice period", values: ["2 weeks"] })).status).toBe(200);
  await until(1, "ready");
  expect((await call("POST", "/applications/1/approve", { updatedAt })).status).toBe(409);
  expect(forms.submissions).toEqual([]);
});

it("changes only what the user edits, then returns to review", async () => {
  await prepare("greenhouse/one?letter=text");
  const before = await detail(1);
  ai.answerWith(() => { throw new Error("An edit must not ask the AI again"); });
  expect((await edit(1, "answer", { key: "how did you hear about this job?", values: ["Not offered"] })).status).toBe(400);
  expect((await edit(1, "answer", { key: "first name", values: [] })).status).toBe(400);
  await edit(1, "answer", { key: "how did you hear about this job?", values: ["Social Media"] });
  const edited = await until(1, "ready");
  const heard = "how did you hear about this job?";
  expect(edited.answers.find(({ key }) => key === heard)).toEqual({ key: heard, values: ["Social Media"], source: "user" });
  expect(new Set(edited.answers.filter(({ key }) => key !== heard).map((answer) => JSON.stringify(answer)))).toEqual(new Set(before.answers.filter(({ key }) => key !== heard).map((answer) => JSON.stringify(answer))));

  await edit(1, "letter", { text: "Dear team,\n\nMy own words.", send: true });
  expect((await until(1, "ready")).answers).toContainEqual(expect.objectContaining({ source: "cover_letter", values: ["Dear team,\n\nMy own words."] }));
  expect(await pdfText(1, "letter")).toContain("My own words.");
  expect((await edit(1, "letter", { text: "Any", send: false })).status).toBe(400); // this form requires a letter
  await approve(1);
  await until(1, "submitted");
  expect(sentFor("one")[0].answers).toMatchObject({ "How did you hear about this job?": "Social Media", "Cover letter": "Dear team,\n\nMy own words." });
});

it("does not send a letter with claims the resume does not support", async () => {
  const bad = written({ letter: [{ sentences: [sentence("I have run Kubernetes for years.")] }] });
  carefulAi({ documents: bad, letter: bad.letter });
  await prepare("greenhouse/one?letter=file", "greenhouse/two?letter=file");
  expect((await approve(1)).body.error).toMatch(/cover letter/);
  await edit(1, "letter", { text: "I built payment services.", send: true });
  await until(1, "ready");
  expect((await approve(1)).status).toBe(200);
  await until(1, "submitted");
  await edit(2, "letter", { text: bad.letter[0]!.sentences[0]!.text, send: false });
  await until(2, "ready");
  expect((await approve(2)).status).toBe(200);
  await until(2, "submitted");
  expect([JSON.stringify(sentFor("one")), JSON.stringify(sentFor("two"))]).toEqual([expect.stringContaining("Cover letter.pdf"), expect.not.stringContaining("Cover letter.pdf")]);
});

it("returns to review when the form changed after approval", async () => {
  await prepare("greenhouse/one");
  await useForm(1, "greenhouse/one?extra=1");
  await approve(1);
  const waiting = await until(1, "needs_answers");
  expect(waiting.events.some(({ message }) => message.includes("new required question"))).toBe(true);
  await answerAll({ "notice period": "4 weeks" });
  expect((await until(1, "ready")).note).toMatch(/changed after you approved/);
  expect(forms.submissions).toEqual([]);
  await approve(1);
  await until(1, "submitted");
  expect(forms.submissions).toHaveLength(1);
});

it("hands over CAPTCHAs, codes and errors, never retries an unclear result, and lets the user decide", async () => {
  await prepare("lever/captcha", "lever/code", "lever/error", "lever/silent");
  for (const [index, after] of ["captcha", "code", "error", "silent"].entries()) await useForm(index + 1, `lever/${after}?after=${after}`);
  for (const id of [1, 2, 3, 4]) await approve(id);
  const expected: ApplicationState[] = ["needs_you", "needs_you", "needs_you", "check_result"];
  const results = await Promise.all(expected.map((state, index) => until(index + 1, state)));
  expect(results.map(({ note }) => note)).toEqual([expect.stringMatching(/CAPTCHA/), expect.stringMatching(/code/), expect.stringMatching(/Phone is not valid/), expect.stringMatching(/did not say/)]);
  await stop(); await start(); // a restart does not send any of them again
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  expect(["code", "silent"].map((job) => sentFor(job).length)).toEqual([1, 1]);
  expect((await approve(4)).status).toBe(409);
  expect((await call("PUT", "/applications/4/outcome", { submitted: false })).body.state).toBe("needs_you");
  expect((await call("PUT", "/applications/4/outcome", { submitted: false })).status).toBe(409);
  expect((await call("PUT", "/applications/1/outcome", { submitted: true })).body.state).toBe("submitted");
  expect(forms.submissions).toHaveLength(2);
});

it("continues safely after a crash while submitting", async () => {
  await prepare("lever/before", "lever/after");
  await stop();
  await query("update applications set state = 'submitting', submit_pressed_at = case when id = 2 then now() end");
  await start();
  await until(1, "submitted");
  expect((await until(2, "check_result")).note).toMatch(/after Submit was pressed/);
  expect([sentFor("before").length, sentFor("after").length]).toEqual([1, 0]);
  // Even a mistake elsewhere in the code could not send it again.
  await expect(query("update applications set state = 'approved' where id = 2")).rejects.toThrow(/never_submit_twice/);
});

it("sends nothing when the form cannot be opened", async () => {
  await prepare("lever/one");
  await useForm(1, "nowhere/one");
  const silent = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await approve(1);
  await vi.waitFor(async () => expect(await detail(1)).toMatchObject({ state: "ready", note: expect.stringMatching(/Nothing was sent/) }), { timeout: 60_000 });
  silent.mockRestore();
});
