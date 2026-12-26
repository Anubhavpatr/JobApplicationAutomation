import { createHash } from "node:crypto";
import type { Answer, FormField, Profile } from "@jobpilot/contracts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import type { OpenQuestion } from "../answering/answering.service.ts";
import { writeDocuments, type Documents } from "../documents/documents.service.ts";
import { getApplicationJob, type ApplicationJob } from "../jobs/jobs.service.ts";
import { getProfileVersion } from "../profile/profile.service.ts";
import { askUser } from "../questions/questions.service.ts";
import { getSettings } from "../settings/settings.service.ts";
import { addSteps, type NewStep } from "../steps/steps.service.ts";
import * as repository from "./applications.repository.ts";

/**
 * What the steps of preparing read and save. They run one after another: read_form, write_documents, print_documents,
 * choose_answers and fill_form. The functions that save run in the transaction that ends a step, and add the next one.
 */

const changed = (userId: number) => publish({ type: "changed", what: "applications" }, userId);
async function next(userId: number, applicationId: number, kind: NewStep["kind"], input?: object) {
  await addSteps([{ kind, userId, applicationId, input }]);
}

/** The first step of new or changed applications. */
export const startPreparing = (userId: number, ids: number[], kind: NewStep["kind"] = "read_form") => addSteps(ids.map((applicationId) => ({ kind, userId, applicationId })));

/** Marks the application as being prepared. Returns whether it still should be. */
export async function startWork(userId: number, id: number): Promise<boolean> {
  const started = await repository.startWork(id);
  if (started) changed(userId);
  return started;
}

export interface Preparing extends repository.ForPreparing { job: ApplicationJob; profile: Profile & { versionId: number } }

/** Everything a step needs to know. */
export async function readPreparing(userId: number, id: number): Promise<Preparing> {
  const application = await repository.readForPreparing(id);
  if (!application) throw new UserFacingError("This application does not exist.", 404);
  const job = await getApplicationJob(application.jobId);
  if (job.closed) throw new UserFacingError("The company closed this job.");
  // After an edit during review, the version that was reviewed still counts.
  const profile = await getProfileVersion(userId, application.keepAnswers ? application.resumeVersionId : null);
  return { ...application, job, profile };
}

export async function saveFields(userId: number, id: number, fields: FormField[]) {
  await repository.writeFields(id, fields);
  await next(userId, id, "write_documents");
}

/** Writes the documents for this job, or returns nothing if what they are made from has not changed. */
export async function writeIfChanged(userId: number, { profile: { facts, resume }, job, keepAnswers, documentsFor, ...stored }: Preparing): Promise<{ documents: Documents; madeFrom: string } | undefined> {
  const { tailorResume } = await getSettings(userId);
  const madeFrom = createHash("sha256").update(JSON.stringify([{ facts, resume }, job.title, job.company, job.description, tailorResume])).digest("hex");
  if (stored.resume && (keepAnswers || documentsFor === madeFrom)) return undefined;
  return { documents: await writeDocuments(userId, { facts, resume }, job, tailorResume), madeFrom };
}

/** From now on the application shows this version of the resume, whatever the user changes later (OWN-3). */
export async function saveDocuments(userId: number, id: number, versionId: number, written: Awaited<ReturnType<typeof writeIfChanged>>) {
  await repository.writeResumeVersion(id, versionId);
  if (written) await repository.writeDocuments(id, { ...written.documents, documentsFor: written.madeFrom });
  await next(userId, id, "print_documents");
}

export async function savePrinted(userId: number, id: number) {
  await repository.markPrinted(id);
  await next(userId, id, "choose_answers");
}

/** The resume was changed while the application waited, so the documents and answers have to follow it. */
export const startOver = (userId: number, id: number) => next(userId, id, "write_documents");

export async function saveAnswers(userId: number, id: number, { fields, answers, open, round }: { fields: FormField[]; answers: Answer[]; open: OpenQuestion[]; round: number }, { job, profile }: Preparing) {
  await repository.writeForm(id, { fields, answers, problems: [], hasScreenshot: false });
  if (!open.length) return next(userId, id, "fill_form", { round });
  await askUser(userId, id, open, job, profile.resume.experience.map(({ company }) => company));
  await repository.moveTo(id, "needs_answers", `Waiting for ${open.length} ${open.length === 1 ? "answer" : "answers"} from you`);
  changed(userId);
  publish({ type: "changed", what: "questions" }, userId);
  await releaseAnswered(userId); // the user may have answered in the meantime
}

/** Filling in the form showed new questions. */
export async function saveNewFields(userId: number, id: number, fields: FormField[], answers: Answer[], round: number) {
  await repository.writeForm(id, { fields, answers, problems: [], hasScreenshot: false });
  await next(userId, id, "choose_answers", { round });
}

export async function saveFilled(userId: number, id: number, form: { fields: FormField[]; answers: Answer[]; problems: string[] }) {
  await repository.writeForm(id, { ...form, hasScreenshot: true });
  await repository.markReady(id);
  changed(userId);
}

/** Continues every application that waited for an answer and now has them all: those of one user, or of everyone. */
export async function releaseAnswered(userId: number | null) {
  await inTransaction(async () => {
    const released = await repository.releaseAnswered(userId);
    await addSteps(released.map((application) => ({ kind: "choose_answers", userId: application.userId, applicationId: application.id })));
    for (const user of new Set(released.map((application) => application.userId))) changed(user);
  });
}

export async function failApplication(userId: number, id: number, reason: string) {
  await repository.moveTo(id, "failed", `Failed: ${reason}`, reason);
  changed(userId);
}

/** For problems that are not this application's fault. Its step waits, and it is queued until then. */
export async function putBackApplication(userId: number, id: number, reason: string) {
  await repository.moveTo(id, "queued", `Put back: ${reason}`);
  changed(userId);
}

/** Adds a line to its history, without changing anything else. */
export async function continueApplication(userId: number, id: number, message: string) {
  await repository.addEvent(id, message);
  changed(userId);
}
