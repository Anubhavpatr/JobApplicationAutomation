import { readFile } from "node:fs/promises";
import type { ApplicationDetail, FillInstruction, FormField } from "@jobpilot/contracts";
import type { Browser } from "playwright-core";
import { UserFacingError } from "../errors/user-facing-error.ts";
import { finishSubmission, getApplication, recordSubmitPressed, returnChangedForm, returnToReview } from "../features/applications/applications.service.ts";
import { documentPath } from "../features/documents/documents.service.ts";
import { getApplicationJob } from "../features/jobs/jobs.service.ts";
import { getProfile } from "../features/profile/profile.service.ts";
import { createOutcomeReader, findBlockers, findChanges, UNCLEAR, type Sent } from "../features/submission/submission.rules.ts";
import { openForm, type FormPage } from "../integrations/browser/form-page.ts";
import { explainError } from "./explain-error.ts";

const MOST_ROUNDS = 4;
const RESULT_TIMEOUT_MS = 30_000;
const LOOK_EVERY_MS = 300;

/**
 * Sends one approved application, at most once. That Submit is pressed is recorded first, and from then on nothing here
 * tries again: whatever goes wrong afterwards ends as "Check result".
 */
export async function submitApplication(id: number, browser: Browser, isStopping: () => boolean) {
  let pressed = false;
  let form: FormPage | undefined;
  try {
    const application = await getApplication(id);
    const job = await getApplicationJob(application.jobId);
    if (job.closed) throw new UserFacingError("The company closed this job.");
    form = await openForm(browser, job.formUrl);
    const { fields, results } = await fillApproved(form, application);

    const changes = findChanges(application.fields, fields, application.answers);
    if (changes.length) return await returnChangedForm(id, changes);
    const blockers = findBlockers(fields, application.answers, application.sendLetter, results);
    const before = await form.outcome();
    if (before.state === "captcha") blockers.push(before.detail);
    if (!blockers.length) blockers.push(...(await form.findSubmitProblems()));
    if (blockers.length) return await finishSubmission(id, { state: "needs_you", note: blockers.join(" ") });

    if (isStopping()) return; // not pressed, so the next start sends it
    pressed = await recordSubmitPressed(id);
    if (!pressed) return; // someone else decided about it in the meantime
    // The page may leave for the next one so quickly that the click itself seems to fail. Only the result counts.
    await form.submit().catch((error) => console.error(`Pressing Submit for application ${id} was interrupted:`, error));
    await finishSubmission(id, await waitForResult(form, createOutcomeReader(before)));
  } catch (error) {
    if (pressed) {
      console.error(`Application ${id} was sent, but the result is unknown:`, error);
      return await finishSubmission(id, UNCLEAR);
    }
    if (isStopping()) return;
    if (!(error instanceof UserFacingError)) console.error(`Application ${id} could not be submitted:`, error);
    await returnToReview(id, `Nothing was sent. ${explainError(error as Error)}`);
  } finally {
    await form?.close().catch(() => undefined);
  }
}

/** Fills in the approved answers and attaches the approved files. Never decides an answer itself. */
async function fillApproved(form: FormPage, { id, answers, sendLetter }: ApplicationDetail): Promise<{ fields: FormField[]; results: { key: string; ok: boolean }[] }> {
  let fields = await form.read();
  const files = await attachments(id, fields, sendLetter);
  const values = (): FillInstruction[] => answers.flatMap(({ key, values }) => {
    const field = fields.find((item) => item.key === key);
    // The site may fill in a blank field from the resume, so a text left blank is emptied.
    return field && (values.length || ["text", "textarea"].includes(field.kind)) ? [{ key, values }] : [];
  });
  let filled = await form.fill([...files, ...values()]);
  const attached = filled.results.filter(({ key }) => files.some((file) => file.key === key));
  for (let round = 1; round < MOST_ROUNDS; round++) {
    const known = new Set(fields.map(({ key }) => key));
    const isNew = filled.fields.some(({ key }) => !known.has(key));
    const present = new Set([...filled.fields.map(({ key }) => key), ...files.map(({ key }) => key)]); // an attached file can replace its field
    if (!isNew) { fields = fields.filter(({ key }) => present.has(key)); break; }
    const gone = fields.filter(({ key }) => files.some((file) => file.key === key));
    const read = await form.read();
    fields = [...read, ...gone.filter(({ key }) => !read.some((field) => field.key === key))];
    filled = await form.fill(values());
  }
  return { fields, results: [...attached, ...filled.results.filter(({ key }) => !files.some((file) => file.key === key))] };
}

async function attachments(id: number, fields: FormField[], sendLetter: boolean): Promise<FillInstruction[]> {
  const { profile } = await getProfile();
  const attach = async (key: string, file: "resume" | "letter", title: string): Promise<FillInstruction> =>
    ({ key, file: { name: `${profile.facts.fullName} - ${title}.pdf`, type: "application/pdf", base64: (await readFile(documentPath(id, file))).toString("base64") } });
  return Promise.all([
    ...fields.filter(({ kind }) => kind === "resume").map(({ key }) => attach(key, "resume", "Resume")),
    ...fields.filter(({ kind }) => kind === "cover_letter" && sendLetter).map(({ key }) => attach(key, "letter", "Cover letter")),
  ]);
}

async function waitForResult(form: FormPage, decide: ReturnType<typeof createOutcomeReader>): Promise<Sent> {
  const end = Date.now() + RESULT_TIMEOUT_MS;
  while (Date.now() < end) {
    // Reading fails for a moment while the site moves to its next page.
    const result = decide(await form.outcome().catch(() => undefined), Date.now());
    if (result) return result;
    if (form.page.isClosed()) break;
    await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
  }
  return UNCLEAR;
}
