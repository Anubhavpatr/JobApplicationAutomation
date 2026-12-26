import type { Browser } from "playwright-core";
import { UserFacingError } from "../errors/user-facing-error.ts";
import { finishSubmission, getApplication, recordSubmitPressed, returnChangedForm, returnToReview } from "../features/applications/applications.service.ts";
import { getApplicationJob } from "../features/jobs/jobs.service.ts";
import { readPreparedForm } from "../features/submission/prepared-form.ts";
import { createOutcomeReader, findChanges, UNCLEAR, type Sent } from "../features/submission/submission.rules.ts";
import { openForm, type FormPage } from "../integrations/browser/form-page.ts";
import { explainError } from "./explain-error.ts";
import { log } from "../tracing/logger.ts";

const RESULT_TIMEOUT_MS = 30_000;
const LOOK_EVERY_MS = 300;

/**
 * Sends one approved application, at most once. That Submit is pressed is recorded first, and from then on nothing here
 * tries again: whatever goes wrong afterwards ends as "Check result".
 */
export async function submitApplication(userId: number, id: number, browser: Browser, isStopping: () => boolean) {
  let pressed = false;
  let form: FormPage | undefined;
  try {
    const application = await getApplication(userId, id);
    const job = await getApplicationJob(application.jobId);
    if (job.closed) throw new UserFacingError("The company closed this job.");
    form = await openForm(browser, job.formUrl);
    const { fields, unfinished: blockers } = await form.fillPrepared(await readPreparedForm(userId, application));

    const changes = findChanges(application.fields, fields, application.answers);
    if (changes.length) return await returnChangedForm(userId, id, changes);
    const before = await form.outcome();
    if (before.state === "captcha") blockers.push(before.detail);
    if (!blockers.length) blockers.push(...(await form.findSubmitProblems()));
    if (blockers.length) return await finishSubmission(userId, id, { state: "needs_you", note: blockers.join(" ") });

    if (isStopping()) return; // not pressed, so the next start sends it
    pressed = await recordSubmitPressed(id);
    if (!pressed) return; // someone else decided about it in the meantime, or the account was disabled
    // The page may leave for the next one so quickly that the click itself seems to fail. Only the result counts.
    await form.submit().catch((error) => log.warn("Pressing Submit was interrupted", {}, error));
    await finishSubmission(userId, id, await waitForResult(form, createOutcomeReader(before)));
  } catch (error) {
    if (pressed) {
      log.error("An application was sent, but the result is unknown", {}, error);
      return await finishSubmission(userId, id, UNCLEAR);
    }
    if (isStopping()) return;
    if (!(error instanceof UserFacingError)) log.error("An application could not be submitted", {}, error);
    await returnToReview(userId, id, `Nothing was sent. ${explainError(error as Error)}`);
  } finally {
    await form?.close().catch(() => undefined);
  }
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
