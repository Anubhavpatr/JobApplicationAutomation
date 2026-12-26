import type { AnswerVersion, FormField, HelpRequest, Resume } from "@jobpilot/contracts";
import { z } from "zod";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { resumeText } from "../../text/resume-text.ts";
import { checkSentences } from "../../truth/truth.rules.ts";
import { askAiAndTell } from "../ai/ai.service.ts";
import { mayHelp, isQuoted } from "../answering/answering.rules.ts";
import { getApplication, getResumeVersion } from "../applications/applications.service.ts";
import { getApplicationJob, type ApplicationJob } from "../jobs/jobs.service.ts";
import { getProfileVersion } from "../profile/profile.service.ts";
import { getUsableModels, requireAi } from "../providers/providers.service.ts";
import { fitToField } from "../questions/questions.rules.ts";
import { listQuestions, readQuestion } from "../questions/questions.service.ts";
import { addSteps } from "../steps/steps.service.ts";
import * as repository from "./answer-help.repository.ts";
import { chooseModel, factsFrom, instructionFor } from "./answer-help.rules.ts";

/** The user watches this on screen, so it ends in any case. */
const MOST_MS = 55_000;
const LONGEST_ADVERT = 8_000;

const INSTRUCTIONS = `You help an applicant to answer one question of a job application. They check and edit what you write.
Use only facts from the resume above and from what the applicant tells you. Never invent experience, numbers, employers, motives or feelings.
Write in the first person, plainly and specifically, without clichés. Answer the question directly. An open question gets 50 to 110 words unless they want something else. A short question gets a short answer.
Give a text answer in "sentences". Mark a sentence "applicant" if it says anything about the applicant, and "job" if it is only about the company or the role.
If options are given, put the fitting ones in "options" instead, copied exactly, and leave "sentences" empty.
Copy the words of the resume that the answer relies on into "evidence", character for character. Leave it empty if there are none.
If the resume does not hold what a truthful answer needs, leave "sentences" and "options" empty and ask the applicant for the missing fact in "missing", as one short question.`;
const Help = z.object({
  sentences: z.array(z.object({ text: z.string(), about: z.enum(["applicant", "job"]) })), options: z.array(z.string()), evidence: z.string(), missing: z.string(),
});

interface Asked { about: repository.About; field: Pick<FormField, "label" | "help" | "kind" | "options" | "multiple" | "maxLength">; resume: Resume; job: ApplicationJob | undefined }

export const listQuestionVersions = async (userId: number, id: number) => { await readQuestion(userId, id); return repository.listVersions(userId, { questionId: id }); };
export const listFieldVersions = async (userId: number, id: number, key: string) => { await getApplication(userId, id); return repository.listVersions(userId, { applicationId: id, key }); };

/** Suggests one answer, for a question that the user is looking at or asked about together with others. */
export async function helpWithQuestion(userId: number, id: number, request: HelpRequest) {
  const { text, jobId, ...question } = await readQuestion(userId, id);
  const { resume } = await getProfileVersion(userId, null);
  await help(userId, { about: { questionId: id }, field: { ...question, label: text, maxLength: question.maxLength || undefined }, resume, job: jobId === null ? undefined : await getApplicationJob(jobId) }, request);
  publish({ type: "changed", what: "questions" }, userId);
}

/** The same for a field during review, from the resume that was used for this application. */
export async function helpWithField(userId: number, id: number, key: string, request: HelpRequest) {
  const { fields, jobId, state } = await getApplication(userId, id);
  const field = fields.find((item) => item.key === key);
  if (!field || state !== "ready") throw new UserFacingError("This answer cannot be changed now.", 409);
  const { resume } = await getProfileVersion(userId, await getResumeVersion(id));
  await help(userId, { about: { applicationId: id, key }, field, resume, job: await getApplicationJob(jobId) }, request);
}

async function help(userId: number, { about, field, resume, job }: Asked, { model, change, wish, from, typed }: HelpRequest) {
  if (!mayHelp(field)) throw new UserFacingError("Only you can answer this question, so the AI is not asked about it.", 409);
  const versions = await repository.listVersions(userId, about);
  const earlier = versions.find((version) => version.id === from);
  const { candidates, models } = await getUsableModels(userId);
  const began = performance.now();
  // A fact that the user gives here is as true as their resume.
  const facts = factsFrom([...versions.map((version) => version.wish), wish]);
  const known: Resume = { ...resume, summary: [resume.summary, facts, typed].filter(Boolean).join("\n") };

  const ask = (mistakes: string[]) => askAiAndTell(userId, {
    purpose: "help", schema: Help, instructions: INSTRUCTIONS, material: `RESUME\n${resumeText(resume)}`, fresh: true, mostMs: MOST_MS - (performance.now() - began), choice: chooseModel(model, candidates, models),
    task: [facts && `The applicant tells you:\n${facts}`, typed && `The applicant has written so far:\n${typed}`, instructionFor(change),
      field.maxLength && `The form allows at most ${field.maxLength} characters.`, mistakes.length && "Your last answer claimed things that nothing supports. Leave them out."].filter(Boolean).join("\n\n"),
    untrusted: {
      question: JSON.stringify({ question: field.label, help: field.help, ...(field.options.length ? { options: field.options, several: field.multiple } : {}) }),
      ...(job ? { "job advert": `Job: ${job.title} at ${job.company}\n\n${job.description.slice(0, LONGEST_ADVERT)}` } : {}),
      ...(earlier ? { "your earlier answer": earlier.values.join("\n") } : {}), ...(mistakes.length ? { "what nothing supports": mistakes.join("\n") } : {}),
    },
    mayRepeat: [...field.options, ...(earlier?.values ?? [])],
  });
  const read = ({ data, ...made }: Awaited<ReturnType<typeof ask>>) => {
    const sentences = data.sentences.filter(({ text }) => text.trim());
    const written = field.options.length ? data.options : sentences.length ? [sentences.map(({ text }) => text.trim()).join(" ")] : [];
    const values = written.length ? fitToField(written, field) : [];
    const problems = values ? checkSentences(field.options.length ? [] : sentences, known, job ?? { company: "", title: "", description: "" })
      : [field.options.length ? "It does not match the options that the form offers." : `It is longer than the ${field.maxLength} characters that the form allows.`];
    return { values: values ?? (field.options.length ? [] : written), problems, evidence: isQuoted(data.evidence, resumeText(known)) ? data.evidence : "", missing: values?.length ? "" : data.missing.trim(), ...made };
  };

  let version: Omit<AnswerVersion, "id" | "at" | "change" | "wish"> = read(await ask([]));
  if (version.problems.length && performance.now() - began < MOST_MS / 2) version = read(await ask(version.problems));
  if (!version.values.length && !version.missing && !version.problems.length) version.missing = "Your resume does not say anything about this. What would you like to mention?";
  await repository.addVersion(userId, about, { ...version, change: change ?? null, wish });
}

/** Starts a suggestion for every open question that has none. They arrive one by one. */
export async function helpWithAll(userId: number): Promise<number> {
  await requireAi(userId);
  const open = (await listQuestions(userId)).open.filter(({ helpAllowed }) => helpAllowed).map(({ id }) => id);
  const wanted = await repository.withoutHelp(userId, open);
  await addSteps(wanted.map((question) => ({ kind: "suggest_answers", userId, input: { question } })));
  return wanted.length;
}

/** Nothing is left once the question is answered. */
export const forgetVersions = repository.removeVersions;
export const forgetOldVersions = repository.forgetOld;
