import { takesLetterText, type Answer, type FormField, type Profile } from "@jobpilot/contracts";
import { z } from "zod";
import { resumeText } from "../../text/resume-text.ts";
import { AiError } from "../../integrations/ai/ai-provider.ts";
import { askAi, askAiEach } from "../ai/ai.service.ts";
import { checkSentences } from "../../truth/truth.rules.ts";
import type { ApplicationJob } from "../jobs/jobs.service.ts";
import { findSavedAnswer } from "../questions/questions.service.ts";
import { fitToField } from "../questions/questions.rules.ts";
import { answerFromFacts, isFile, isOpenEnded, isQuoted, onlyTheUserMayAnswer } from "./answering.rules.ts";

const FROM_RESUME = `You answer job application questions using only the applicant's resume, given above.
If the resume states the answer outright, set "stated" to true, give the answer in "values", and copy the exact supporting words from the resume into "evidence", character for character.
Otherwise set "stated" to false and leave "evidence" empty. That includes anything you would have to calculate, estimate, infer or guess. You may still put your best guess in "values": the applicant is asked, and sees it as a suggestion.
Never treat something missing from the resume as a "No".
When options are given, copy the chosen ones exactly. Otherwise give one short value.`;

const DRAFTS = `You draft answers to open questions in a job application, in the first person, for the applicant to check.
Write 50 to 110 words for each question, plain and specific, without clichés.
Use only facts from the resume above and the job advert. Never invent experience, numbers, employers or feelings about products the applicant has not used.
Give each answer as sentences. Mark a sentence "applicant" if it says anything about the applicant, and "job" if it is only about the company or the role.`;

const FromResume = z.object({ stated: z.boolean(), values: z.array(z.string()), evidence: z.string() });
const Drafts = z.object({ drafts: z.array(z.object({ number: z.int(), sentences: z.array(z.object({ text: z.string(), about: z.enum(["applicant", "job"]) })) })) });
const LONGEST_ADVERT = 8_000;

/** If the AI's replies cannot be used, the questions go to the user. That is better than an application that fails. */
const orNothing = <T>(nothing: T, ask: () => Promise<T>): Promise<T> => ask().catch((error) => {
  if (error instanceof AiError && error.kind === "reply") return nothing;
  throw error;
});

export interface OpenQuestion { field: FormField; suggestion: string }
export interface Chosen { answers: Answer[]; open: OpenQuestion[] }

/** Answers that were already reviewed, as far as they still fit the form. The letter is not one of them, because it can be edited. */
export const keepReviewed = (fields: FormField[], reviewed: Answer[]) => reviewed.filter(({ key, values, source }) => {
  const field = fields.find((item) => item.key === key);
  return field && source !== "cover_letter" && !takesLetterText(field) && (values.length ? fitToField(values, field) : !field.required);
});

/** Chooses each answer in the order of section 4 of the spec. Whatever is required and still unknown goes to the user. */
export async function chooseAnswers(userId: number, fields: FormField[], job: ApplicationJob, { facts, resume }: Profile, coverLetter: string | undefined): Promise<Chosen> {
  const employers = resume.experience.map(({ company }) => company);
  const answers = new Map<string, Answer>();
  const suggestions = new Map<string, string>();
  const unanswered = (test: (field: FormField) => boolean) => fields.filter((field) => !isFile(field) && !answers.has(field.key) && test(field));
  const add = (field: FormField, answer: Omit<Answer, "key">) => answers.set(field.key, { key: field.key, ...answer });

  for (const field of unanswered(takesLetterText)) {
    const letter = coverLetter && fitToField([coverLetter], field);
    if (letter) add(field, { values: letter, source: "cover_letter" });
    else if (!field.required) add(field, { values: [], source: "blank" });
  }
  for (const field of unanswered(() => true)) {
    const fact = answerFromFacts(field, facts) ?? (await findSavedAnswer(userId, field, job, employers));
    if (fact) add(field, fact);
  }

  // Optional questions are worth a request too: a stated answer can help, and most are remembered for the next form.
  const askable = unanswered((field) => !onlyTheUserMayAnswer(field) && !isOpenEnded(field) && !takesLetterText(field));
  if (askable.length) {
    const material = resumeText(resume);
    const replies = await orNothing([], () => askAiEach(userId, {
      purpose: "answers", schema: FromResume, instructions: FROM_RESUME, material: `RESUME\n${material}`, mayRepeat: askable.flatMap(({ options }) => options),
      questions: askable.map(({ label, help, options, multiple }) => ({ question: label, details: JSON.stringify({ help, options, multiple }) })),
    }));
    for (const [index, field] of askable.entries()) {
      const reply = replies[index];
      const values = reply && fitToField(reply.values.filter((value) => value.trim()), field);
      if (!values) continue;
      if (reply.stated && isQuoted(reply.evidence, material)) add(field, { values, source: "resume", evidence: reply.evidence });
      else suggestions.set(field.key, values.join(", "));
    }
  }

  const draftable = unanswered((field) => field.required && isOpenEnded(field) && !onlyTheUserMayAnswer(field));
  if (draftable.length) {
    const material = resumeText(resume);
    const { drafts } = await orNothing({ drafts: [] }, () => askAi(userId, {
      purpose: "answers", length: "long", schema: Drafts, instructions: DRAFTS, material: `RESUME\n${material}`,
      untrusted: {
        "job advert": `Job: ${job.title} at ${job.company}\n\n${job.description.slice(0, LONGEST_ADVERT)}`,
        "questions of the application form": draftable.map((field, index) => `${index + 1}. ${field.label}${field.help ? ` (${field.help})` : ""}`).join("\n"),
      },
    }));
    for (const { number, sentences } of drafts) {
      const field = draftable[number - 1];
      const text = sentences.map((sentence) => sentence.text.trim()).filter(Boolean).join(" ");
      if (!field || !text) continue;
      const values = fitToField([text], field);
      if (values && !checkSentences(sentences, resume, job).length) add(field, { values, source: "draft" });
      else suggestions.set(field.key, text);
    }
  }

  const open = unanswered((field) => field.required).map((field) => ({ field, suggestion: suggestions.get(field.key) ?? "" }));
  for (const field of unanswered((field) => !field.required)) add(field, { values: [], source: "blank" });
  return { answers: fields.flatMap((field) => answers.get(field.key) ?? []), open };
}
