import { createHash } from "node:crypto";
import { APPLICATION_STATES, type Answer, type ApplicationDetail, type ApplicationQuery, type ApplicationState, type FormField, type Profile, type QueueInput, type QueueResult, type Work } from "@jobpilot/contracts";
import type { JobPage } from "../../integrations/job-boards/registry.ts";
import type { Browser } from "playwright-core";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { createLetterPdf, createPdfs, saveFile, writeDocuments, type Documents } from "../documents/documents.service.ts";
import { findCandidates, getCandidates, type ApplicationJob } from "../jobs/jobs.service.ts";
import { getMasterResume } from "../profile/profile.service.ts";
import { deleteAnswer, saveAnswer } from "../questions/questions.service.ts";
import type { Sent } from "../submission/submission.rules.ts";
import { getSelectedAi, getSettings } from "../settings/settings.service.ts";
import * as repository from "./applications.repository.ts";
import { chooseWithinLimit } from "./applications.rules.ts";

const changed = () => publish({ type: "changed", what: "applications" });

/** Queues the chosen jobs, or the best ones, up to the limit for each company. */
export async function queueJobs(input: QueueInput): Promise<QueueResult> {
  if (!(await getMasterResume())) throw new UserFacingError("Save your resume in Profile first.", 409);
  await getSelectedAi(); // explains a missing key or model now, instead of failing every application later
  const byChoice = "jobIds" in input;
  const jobs = byChoice ? await getCandidates(input.jobIds) : await findCandidates(input.minScore);
  const { perCompanyLimit } = await getSettings();
  const { chosen, overLimit } = chooseWithinLimit(jobs, perCompanyLimit, await repository.countByCompany(), byChoice ? jobs.length : input.best);
  const queued = await repository.addApplications(chosen.map(({ id }) => id));
  changed();
  if (queued) publish({ type: "changed", what: "jobs" });
  return { queued, overCompanyLimit: overLimit, notAvailable: byChoice ? new Set(input.jobIds).size - jobs.length : 0 };
}

export const listApplications = (query: ApplicationQuery) => repository.listApplications(query);

export const findApplicationByPage = (url: string, job?: JobPage) => repository.findByPage(url, job);

export async function getApplication(id: number): Promise<ApplicationDetail> {
  const application = await repository.readApplication(id);
  if (!application) throw new UserFacingError("This application does not exist.", 404);
  return application;
}

let waitingFor: string | null = null;
export function setWaitingFor(reason: string | null) {
  if (reason === waitingFor) return;
  waitingFor = reason;
  changed();
}

export async function getWork(): Promise<Work> {
  const [counts, paused] = await Promise.all([repository.countStates(), repository.readPaused()]);
  const found = new Map(counts.map(({ state, count }) => [state, count]));
  return { counts: Object.fromEntries(APPLICATION_STATES.map((state) => [state, found.get(state) ?? 0])) as Record<ApplicationState, number>, paused, waitingFor };
}

export const isPaused = () => repository.readPaused();
export async function setPaused(paused: boolean) {
  await repository.writePaused(paused);
  changed();
}

export async function retry(id: number) {
  const { state } = await getApplication(id);
  if (state !== "failed" || !(await repository.moveTo(id, "queued", "Queued again"))) throw new UserFacingError("Only a failed application can be tried again.", 409);
  changed();
}

export async function skip(id: number) {
  await getApplication(id);
  if (!(await repository.moveTo(id, "skipped", "Skipped"))) throw new UserFacingError("This application cannot be skipped right now.", 409);
  changed();
}

/** One answer releases every application that waited only for it. */
export async function answerQuestion(id: number, values: string[]) {
  await saveAnswer(id, values);
  await releaseAnswered();
}

export const forgetAnswer = (id: number) => deleteAnswer(id);

export async function releaseAnswered() {
  if (await repository.releaseAnswered()) changed();
}

// What the workers use:

export async function claimNext(): Promise<repository.Claimed | undefined> {
  const claimed = await repository.claimNext();
  if (claimed) changed();
  return claimed;
}

export async function recoverInterrupted() {
  await repository.recoverPreparing();
  await repository.recoverSubmitting();
}
export const readForPreparing = (id: number) => repository.readForPreparing(id);

/** Returns the documents for this job, writing them only if what they are made from has changed. */
export async function prepareDocuments(id: number, browser: Browser, profile: Profile, job: ApplicationJob): Promise<Documents> {
  const { tailorResume } = await getSettings();
  const madeFrom = createHash("sha256").update(JSON.stringify([profile, job.title, job.company, job.description, tailorResume])).digest("hex");
  const stored = await repository.readForPreparing(id);
  if (stored?.resume && (stored.keepAnswers || stored.documentsFor === madeFrom)) {
    const documents = { ...stored, resume: stored.resume };
    if (stored.letterChanged) {
      await createLetterPdf(browser, id, profile.facts, stored.coverLetter);
      await repository.writeDocuments(id, documents);
    }
    return documents;
  }
  const documents = await writeDocuments(profile, job, tailorResume);
  await createPdfs(browser, id, profile.facts, documents);
  await repository.writeDocuments(id, { ...documents, documentsFor: madeFrom });
  return documents;
}

export async function finishAsReady(id: number, form: { fields: FormField[]; answers: Answer[]; problems: string[]; screenshot: Buffer }) {
  await saveFile(id, "screenshot", form.screenshot);
  await repository.writeForm(id, { ...form, hasScreenshot: true });
  await repository.markReady(id);
  changed();
}

export async function waitForAnswers(id: number, fields: FormField[], answers: Answer[], questions: number) {
  await repository.writeForm(id, { fields, answers, problems: [], hasScreenshot: false });
  await repository.moveTo(id, "needs_answers", `Waiting for ${questions} ${questions === 1 ? "answer" : "answers"} from you`);
  changed();
  publish({ type: "changed", what: "questions" });
  await releaseAnswered(); // the user may have answered in the meantime
}

export async function fail(id: number, reason: string) {
  await repository.moveTo(id, "failed", `Failed: ${reason}`, reason);
  changed();
}

export async function returnToReview(id: number, reason: string) {
  await repository.moveTo(id, "ready", reason, reason);
  changed();
}

export async function returnChangedForm(id: number, changes: string[]) {
  await repository.returnChanged(id, `The form changed after you approved it, so nothing was sent. ${changes.join(" ")}`);
  changed();
}

export const recordSubmitPressed = (id: number) => repository.recordSubmitPressed(id);

const RESULTS = { submitted: "Submitted, and confirmed by the site", needs_you: "Handed over to you", check_result: "The result is unclear" };
export async function finishSubmission(id: number, { state, note }: Sent) {
  await repository.moveTo(id, state, RESULTS[state], note);
  changed();
}

/** For problems that are not this application's fault. */
export async function putBack({ id, state }: repository.Claimed, reason: string) {
  await repository.moveTo(id, state === "submitting" ? "approved" : "queued", `Put back: ${reason}`);
  changed();
}
