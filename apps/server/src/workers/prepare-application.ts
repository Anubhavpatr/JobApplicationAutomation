import type { Answer, FillInstruction, FormField } from "@jobpilot/contracts";
import type { Browser } from "playwright-core";
import { UserFacingError } from "../errors/user-facing-error.ts";
import { chooseAnswers, keepReviewed, type OpenQuestion } from "../features/answering/answering.service.ts";
import { finishAsReady, prepareDocuments, readForPreparing, recordResumeVersion, waitForAnswers } from "../features/applications/applications.service.ts";
import { getApplicationJob } from "../features/jobs/jobs.service.ts";
import { getProfileVersion } from "../features/profile/profile.service.ts";
import { nameFollowUps } from "../features/questions/questions.rules.ts";
import { askUser } from "../features/questions/questions.service.ts";
import { openForm } from "../integrations/browser/form-page.ts";

/** Answering one question can reveal another. More rounds than this means the form does something unexpected. */
const MOST_ROUNDS = 4;

/** Prepares one application up to review. Nothing is sent, and the form never receives the resume or the letter. */
export async function prepareApplication(userId: number, id: number, browser: Browser) {
  const application = await readForPreparing(id);
  if (!application) return;
  // After an edit during review, the version that was reviewed still counts.
  const profile = await getProfileVersion(userId, application.keepAnswers ? application.resumeVersionId : null);
  await recordResumeVersion(id, profile.versionId);
  const job = await getApplicationJob(application.jobId);
  if (job.closed) throw new UserFacingError("The company closed this job.");

  const form = await openForm(browser, job.formUrl); // first, so that a form that cannot be opened costs no AI use
  let documents: ReturnType<typeof prepareDocuments> | undefined;
  try {
    let fields = await form.read();
    documents = prepareDocuments(userId, id, browser, profile, job); // at the same time as choosing the answers
    documents.catch(() => undefined); // reported below
    const letter = documents.then(({ coverLetter }) => (application.sendLetter ? coverLetter : undefined));
    letter.catch(() => undefined);
    const answers: Answer[] = [];
    let open: OpenQuestion[] = [];
    let unknown = fields;
    let results: { key: string; ok: boolean }[] = [];
    for (let round = 0; round < MOST_ROUNDS && unknown.length; round++) {
      const kept = application.keepAnswers ? keepReviewed(unknown, application.answers) : [];
      const wanted = new Set(unknown.map(({ key }) => key).filter((key) => !kept.some((answer) => answer.key === key)));
      const chosen = await chooseAnswers(userId, nameFollowUps(fields).filter(({ key }) => wanted.has(key)), job, profile, () => letter);
      answers.push(...kept, ...chosen.answers);
      open = chosen.open;
      if (open.length) break;
      const known = new Set(fields.map(({ key }) => key));
      const filled = await form.fill(toInstructions(answers));
      ({ results } = filled);
      unknown = [];
      fields = fields.filter(({ key }) => filled.fields.some((field) => field.key === key)); // some questions disappear again
      if (filled.fields.every(({ key }) => known.has(key))) break;
      fields = await form.read(); // only this also finds the options of the new questions
      unknown = fields.filter(({ key }) => !known.has(key));
    }
    await documents;
    if (open.length) {
      await askUser(userId, id, open, job, profile.resume.experience.map(({ company }) => company));
      await waitForAnswers(userId, id, fields, answers, open.length);
      return;
    }
    await finishAsReady(userId, id, { fields, answers, problems: problemsOf(fields, answers, results, unknown), screenshot: await form.screenshot() });
  } finally {
    await Promise.allSettled([documents, form.close()]); // nothing may go on after the worker is released
  }
}

const toInstructions = (answers: Answer[]): FillInstruction[] => answers.filter(({ values }) => values.length).map(({ key, values }) => ({ key, values }));

/** What the user has to look at, because the form did not take an answer or asks for something JobPilot does not have. */
function problemsOf(fields: FormField[], answers: Answer[], results: { key: string; ok: boolean }[], unknown: FormField[]): string[] {
  const failed = new Set(results.filter(({ ok }) => !ok).map(({ key }) => key));
  const answered = new Set(answers.map(({ key }) => key));
  return [
    ...fields.filter(({ key }) => failed.has(key)).map(({ label }) => `The form did not accept the answer to "${label}".`),
    ...fields.filter(({ kind, required }) => kind === "file" && required).map(({ label }) => `The form asks for a file that you need to add yourself: "${label}".`),
    ...unknown.filter(({ key, required }) => required && !answered.has(key)).map(({ label }) => `"${label}" is not answered.`),
  ];
}
