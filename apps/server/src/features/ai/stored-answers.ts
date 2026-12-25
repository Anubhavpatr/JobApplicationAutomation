import { createHash } from "node:crypto";
import * as questions from "../../database/qdrant/ai-questions.ts";
import * as answers from "../../database/redis/ai-answers.ts";
import { redis } from "../../database/redis/connection.ts";
import { embed } from "../../integrations/embeddings/embeddings.ts";
import { meanTheSame } from "./same-meaning.ts";

const KEEP_SECONDS = 30 * 24 * 60 * 60;
const LEAST_SIMILARITY = 0.8; // only finds candidates, meanTheSame() decides

export const hashOf = (...parts: unknown[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");

/** The cache only saves money. Whatever goes wrong with it, the caller carries on as if nothing was stored. */
async function orNothing<T, Nothing>(task: () => Promise<T>, nothing: Nothing): Promise<T | Nothing> {
  if (!redis.isReady) return nothing;
  try {
    return await task();
  } catch (error) {
    console.warn("Skipped the AI answer cache:", (error as Error).message);
    return nothing;
  }
}

export const findExact = (key: string) => orNothing(async () => parse(await answers.readAnswer(key)), undefined);

export const store = (key: string, answer: unknown) => orNothing(() => answers.writeAnswer(key, JSON.stringify(answer), KEEP_SECONDS), undefined);

/** The answer to a question that means the same and had exactly the same surroundings. */
export const findByMeaning = (question: string, surroundings: string) => orNothing(async () => {
  const [vector] = await embed([question]);
  for (const earlier of await questions.closestAiQuestions(vector, surroundings, LEAST_SIMILARITY)) {
    if (!meanTheSame(earlier.question, question)) continue;
    const answer = parse(await answers.readAnswer(earlier.key));
    if (answer !== undefined) return answer;
  }
  return undefined;
}, undefined);

export const storeForMeaning = (answered: (questions.AiQuestion & { answer: unknown })[]) => orNothing(async () => {
  for (const { key, answer } of answered) await answers.writeAnswer(key, JSON.stringify(answer), KEEP_SECONDS);
  const vectors = await embed(answered.map((item) => item.question));
  await questions.saveAiQuestions(answered.map(({ answer: _, ...item }, index) => ({ ...item, vector: vectors[index] })), KEEP_SECONDS);
}, undefined);

export const count = (what: "reused" | "sent", by = 1) => orNothing(() => answers.count(what, by), undefined);
export const readCounts = () => orNothing(answers.readCounts, undefined);

/** Unlike the rest, this reports a failure, because the user asked for it. */
export async function clear() {
  await answers.deleteAnswers();
  await questions.deleteAiQuestions();
}

export const prepare = () => orNothing(questions.prepareAiQuestions, undefined);

function parse(text: string | null): unknown {
  return text === null ? undefined : JSON.parse(text);
}
