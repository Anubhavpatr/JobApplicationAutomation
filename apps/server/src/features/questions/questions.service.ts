import type { FormField, QuestionList } from "@jobpilot/contracts";
import { z } from "zod";
import * as vectors from "../../database/qdrant/saved-questions.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { embed } from "../../integrations/embeddings/embeddings.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { askAi } from "../ai/ai.service.ts";
import { mayHelp } from "../answering/answering.rules.ts";
import { labelOf } from "../places/read-location.ts";
import { getSettings } from "../settings/settings.service.ts";
import { EVERYWHERE, fitToField, haveSameDetails, scopeOf, withoutCompany, wordingOf, type JobPlace } from "./questions.rules.ts";
import * as repository from "./questions.repository.ts";
import { log } from "../../tracing/logger.ts";

const SAME_QUESTION = `Decide whether two job application questions ask for exactly the same information, so that a truthful answer to one is always a truthful answer to the other.
If there is any doubt, answer false.`;

const identify = (field: Pick<FormField, "label" | "kind">, job: JobPlace, employers: string[]) => {
  const { scope, placeKeys } = scopeOf(field, job, employers);
  const text = scope === EVERYWHERE ? withoutCompany(field.label, job.company) : field.label;
  const appliesTo = scope === EVERYWHERE ? "Everywhere" : placeKeys ? placeKeys.map(labelOf).join("; ") : job.company;
  return { scope, text, wording: wordingOf(text), appliesTo };
};

export interface FoundAnswer { values: string[]; source: "saved" | "similar"; evidence?: string; questionId: number }

/** An answer the user gave before to this question, or to one that means the same. */
export async function findSavedAnswer(userId: number, field: FormField, job: JobPlace, employers: string[]): Promise<FoundAnswer | undefined> {
  const { scope, wording, text } = identify(field, job, employers);
  for (const saved of await repository.findAnswers(userId, wording, scope)) {
    const values = fitToField(saved.answer, field);
    if (values) return { values, source: "saved", questionId: saved.id };
  }
  const { similarityThreshold } = await getSettings(userId);
  const [vector] = await embed([wording]);
  const ids = await vectors.similarQuestions(userId, vector, scope, similarityThreshold);
  const answers = new Map((ids.length ? await repository.readAnswers(userId, ids) : []).map((answer) => [answer.id, answer]));
  for (const id of ids) {
    const saved = answers.get(id);
    const values = saved && haveSameDetails(saved.text, text) && fitToField(saved.answer, field);
    if (!values) continue;
    const { same } = await askAi(userId, {
      purpose: "same question", schema: z.object({ same: z.boolean() }), instructions: SAME_QUESTION, material: null, untrusted: { "question 1": saved.text, "question 2": text },
    });
    if (same) return { values, source: "similar", evidence: saved.text, questionId: saved.id };
  }
  return undefined;
}

/** Records the questions an application waits for. */
export async function askUser(userId: number, applicationId: number, open: { field: FormField; suggestion: string }[], job: JobPlace, employers: string[]) {
  await repository.linkQuestions(userId, applicationId, open.map(({ field, suggestion }) => ({
    ...identify(field, job, employers), help: field.help, kind: field.kind, options: field.options, multiple: field.multiple, maxLength: field.maxLength ?? 0, suggestion,
  })));
}

export async function listQuestions(userId: number): Promise<QuestionList> {
  const questions = (await repository.listQuestions(userId)).map(({ jobId: _, ...question }) => ({ ...question, helpAllowed: mayHelp({ label: question.text, kind: question.kind }) }));
  return { open: questions.filter(({ answer, waiting }) => !answer && waiting > 0), saved: questions.filter(({ answer }) => answer) };
}

/** Saves an answer. Applications that waited only for it continue: the caller releases them. */
export async function saveAnswer(userId: number, id: number, values: string[]) {
  const question = await readQuestion(userId, id);
  const answer = fitToField(values, question);
  if (!answer && !question.options.length) throw new UserFacingError(`The form allows at most ${question.maxLength} characters.`);
  if (!answer) throw new UserFacingError(question.multiple ? "Choose from the options that are offered." : "Choose one of the options that are offered.");
  const saved = await repository.writeAnswer(userId, id, answer);
  // Finding it by meaning is an extra. The answer itself is already saved.
  if (saved) await embed([saved.wording]).then(([vector]) => vectors.saveQuestionVectors([{ id, userId, scope: saved.scope, vector }])).catch((error) => log.warn("An answer cannot be found by meaning yet", { account: userId }, error));
  publish({ type: "changed", what: "questions" }, userId);
}

export async function deleteAnswer(userId: number, id: number) {
  await readQuestion(userId, id);
  await vectors.deleteQuestionVector(id);
  await repository.removeAnswer(userId, id);
  publish({ type: "changed", what: "questions" }, userId);
}

const BATCH = 64;

/** Stores the vectors of answered questions again if any are missing, for example after the vector database was emptied. */
export async function restoreQuestionVectors() {
  if ((await vectors.countQuestionVectors()) >= (await repository.countAnswered())) return;
  for (let after = 0; ;) {
    const questions = await repository.listAnswered(after, BATCH);
    if (!questions.length) return;
    const embedded = await embed(questions.map(({ wording }) => wording));
    await vectors.saveQuestionVectors(questions.map(({ id, userId, scope }, index) => ({ id, userId, scope, vector: embedded[index] })));
    after = questions.at(-1)!.id;
  }
}

export async function readQuestion(userId: number, id: number): Promise<repository.StoredQuestion> {
  const [question] = await repository.listQuestions(userId, id);
  if (!question) throw new UserFacingError("This question no longer exists.", 404);
  return question;
}
