import { createHash } from "node:crypto";
import { APPLICATION_STATES, type Answer, type ApplicationDetail, type ApplicationQuery, type ApplicationState, type FormField, type Profile, type QueueInput, type QueueResult, type Work } from "@jobpilot/contracts";
import type { JobPage } from "../../integrations/job-boards/registry.ts";
import type { Browser } from "playwright-core";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { createLetterPdf, createPdfs, saveFile, writeDocuments, type Documents } from "../documents/documents.service.ts";
import { findCandidates, getCandidates, type ApplicationJob } from "../jobs/jobs.service.ts";
import { getMasterResume } from "../profile/profile.service.ts";
import { getPreferences } from "../search-preferences/search.service.ts";
import { oldestWaitingSeconds, waitingWork } from "../../tracing/metrics.ts";
import { deleteAnswer, saveAnswer } from "../questions/questions.service.ts";
import type { Sent } from "../submission/submission.rules.ts";
import { getSelectedAi, getSettings } from "../settings/settings.service.ts";
import * as repository from "./applications.repository.ts";
import { chooseWithinLimit } from "./applications.rules.ts";

const changed = (userId: number) => publish({ type: "changed", what: "applications" }, userId);

/** Queues the chosen jobs, or the best ones, up to the limit for each company. */
export async function queueJobs(userId: number, input: QueueInput): Promise<QueueResult> {
  if (!(await getMasterResume(userId))) throw new UserFacingError("Save your resume in Profile first.", 409);
  await getSelectedAi(userId); // explains a missing key or model now, instead of failing every application later
  const byChoice = "jobIds" in input;
  const jobs = byChoice ? await getCandidates(userId, input.jobIds) : await findCandidates(userId, input.minScore);
  const { perCompanyLimit } = await getSettings(userId);
  const { chosen, overLimit } = chooseWithinLimit(jobs, perCompanyLimit, await repository.countByCompany(userId), byChoice ? jobs.length : input.best);
  const queued = await repository.addApplications(userId, chosen.map(({ id }) => id), await getPreferences(userId));
  changed(userId);
  if (queued) publish({ type: "changed", what: "jobs" }, userId);
  return { queued, overCompanyLimit: overLimit, notAvailable: byChoice ? new Set(input.jobIds).size - jobs.length : 0 };
}

export const listApplications = (userId: number, query: ApplicationQuery) => repository.listApplications(userId, query);

export const findApplicationByPage = (userId: number, url: string, job?: JobPage) => repository.findByPage(userId, url, job);

/** Someone else's application gives the same answer as one that does not exist. */
export async function getApplication(userId: number, id: number): Promise<ApplicationDetail> {
  const application = await repository.readApplication(userId, id);
  if (!application) throw new UserFacingError("This application does not exist.", 404);
  return application;
}

const waitingFor = new Map<number, string>();
export function setWaitingFor(userId: number, reason: string | null) {
  if (reason === (waitingFor.get(userId) ?? null)) return;
  if (reason) waitingFor.set(userId, reason);
  else waitingFor.delete(userId);
  changed(userId);
}

export async function getWork(userId: number): Promise<Work> {
  const [counts, paused] = await Promise.all([repository.countStates(userId), repository.readPaused(userId)]);
  const found = new Map(counts.map(({ state, count }) => [state, count]));
  return {
    counts: Object.fromEntries(APPLICATION_STATES.map((state) => [state, found.get(state) ?? 0])) as Record<ApplicationState, number>,
    paused, waitingFor: waitingFor.get(userId) ?? null,
  };
}

export async function setPaused(userId: number, paused: boolean) {
  await repository.writePaused(userId, paused);
  changed(userId);
}

export async function retry(userId: number, id: number) {
  const { state } = await getApplication(userId, id);
  if (state !== "failed" || !(await repository.moveTo(id, "queued", "Queued again"))) throw new UserFacingError("Only a failed application can be tried again.", 409);
  changed(userId);
}

export async function skip(userId: number, id: number) {
  await getApplication(userId, id);
  if (!(await repository.moveTo(id, "skipped", "Skipped"))) throw new UserFacingError("This application cannot be skipped right now.", 409);
  changed(userId);
}

/** One answer releases every application of this user that waited only for it. */
export async function answerQuestion(userId: number, id: number, values: string[]) {
  await saveAnswer(userId, id, values);
  await releaseAnswered(userId);
}

export const forgetAnswer = (userId: number, id: number) => deleteAnswer(userId, id);

export async function releaseAnswered(userId: number) {
  if (await repository.releaseAnswered(userId)) changed(userId);
}

/** For monitoring: how much waits, and for how long. */
export async function measureWaiting() {
  const { states, oldestSeconds } = await repository.readWaiting();
  for (const state of APPLICATION_STATES) waitingWork.set({ state }, states.get(state) ?? 0);
  oldestWaitingSeconds.set(oldestSeconds);
}

// What the workers use. They get the application's owner when they claim it.

export async function claimNext(exceptUsers: number[] = []): Promise<repository.Claimed | undefined> {
  const claimed = await repository.claimNext(exceptUsers);
  if (claimed) changed(claimed.userId);
  return claimed;
}

export async function recoverInterrupted() {
  await repository.recoverPreparing();
  await repository.recoverSubmitting();
  await repository.releaseAnswered(null);
}
export const readForPreparing = (id: number) => repository.readForPreparing(id);

/** From now on the application shows this version of the resume, whatever the user changes later (OWN-3). */
export const recordResumeVersion = (id: number, versionId: number) => repository.writeResumeVersion(id, versionId);

/** Returns the documents for this job, writing them only if what they are made from has changed. */
export async function prepareDocuments(userId: number, id: number, browser: Browser, { facts, resume }: Profile, job: ApplicationJob): Promise<Documents> {
  const profile = { facts, resume };
  const { tailorResume } = await getSettings(userId);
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
  const documents = await writeDocuments(userId, profile, job, tailorResume);
  await createPdfs(browser, id, profile.facts, documents);
  await repository.writeDocuments(id, { ...documents, documentsFor: madeFrom });
  return documents;
}

export async function finishAsReady(userId: number, id: number, form: { fields: FormField[]; answers: Answer[]; problems: string[]; screenshot: Buffer }) {
  await saveFile(id, "screenshot", form.screenshot);
  await repository.writeForm(id, { ...form, hasScreenshot: true });
  await repository.markReady(id);
  changed(userId);
}

export async function waitForAnswers(userId: number, id: number, fields: FormField[], answers: Answer[], questions: number) {
  await repository.writeForm(id, { fields, answers, problems: [], hasScreenshot: false });
  await repository.moveTo(id, "needs_answers", `Waiting for ${questions} ${questions === 1 ? "answer" : "answers"} from you`);
  changed(userId);
  publish({ type: "changed", what: "questions" }, userId);
  await releaseAnswered(userId); // the user may have answered in the meantime
}

export async function fail(userId: number, id: number, reason: string) {
  await repository.moveTo(id, "failed", `Failed: ${reason}`, reason);
  changed(userId);
}

export async function returnToReview(userId: number, id: number, reason: string) {
  await repository.moveTo(id, "ready", reason, reason);
  changed(userId);
}

export async function returnChangedForm(userId: number, id: number, changes: string[]) {
  await repository.returnChanged(id, `The form changed after you approved it, so nothing was sent. ${changes.join(" ")}`);
  changed(userId);
}

export const recordSubmitPressed = (id: number) => repository.recordSubmitPressed(id);

const RESULTS = { submitted: "Submitted, and confirmed by the site", needs_you: "Handed over to you", check_result: "The result is unclear" };
export async function finishSubmission(userId: number, id: number, { state, note }: Sent) {
  await repository.moveTo(id, state, RESULTS[state], note);
  changed(userId);
}

/** For problems that are not this application's fault. */
export async function putBack({ id, userId, state }: repository.Claimed, reason: string) {
  await repository.moveTo(id, state === "submitting" ? "approved" : "queued", `Put back: ${reason}`);
  changed(userId);
}
