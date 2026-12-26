import type { Answer, FillInstruction, FormField } from "@jobpilot/contracts";
import { readPreparing, saveFilled, saveNewFields } from "../../features/applications/preparing.service.ts";
import { saveFile } from "../../features/documents/documents.service.ts";
import { withForm } from "../../integrations/browser/form-page.ts";
import type { StepHandler } from "../step-handlers.ts";
import { RoundSchema } from "./choose-answers.ts";

/** Answering one question can reveal another. More rounds than this means the form does something unexpected. */
const MOST_ROUNDS = 4;

/** Tries the answers in a fresh copy of the form. Nothing is sent, and the form never receives the resume or the letter as a file. */
export const fillFormStep: StepHandler = async ({ userId, applicationId, input }) => {
  const round = (RoundSchema.parse(input)?.round ?? 0) + 1;
  const { job, answers, ...stored } = await readPreparing(userId, applicationId!);
  const known = new Set(stored.fields.map(({ key }) => key));
  const { fields, results, unknown, screenshot } = await withForm(job.formUrl, async (form) => {
    const filled = await form.fill(answers.filter(({ values }) => values.length).map(({ key, values }): FillInstruction => ({ key, values })));
    const isNew = filled.fields.some(({ key }) => !known.has(key));
    // Reading the whole form again also finds the options of the new questions. Some earlier ones may have disappeared.
    const now = isNew ? await form.read() : stored.fields.filter(({ key }) => filled.fields.some((field) => field.key === key));
    return { fields: now, results: filled.results, unknown: now.filter(({ key }) => !known.has(key)), screenshot: await form.screenshot() };
  });
  if (unknown.length && round < MOST_ROUNDS) return { save: () => saveNewFields(userId, applicationId!, fields, answers, round) };
  await saveFile(applicationId!, "screenshot", screenshot);
  return { save: () => saveFilled(userId, applicationId!, { fields, answers, problems: problemsOf(fields, answers, results, unknown) }) };
};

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
