import { createHash } from "node:crypto";
import * as questions from "../../database/qdrant/ai-questions.ts";
import * as answers from "../../database/redis/ai-answers.ts";
import { redis } from "../../database/redis/connection.ts";
import { embed } from "../../integrations/embeddings/embeddings.ts";
import { meanTheSame } from "./same-meaning.ts";
import { log } from "../../tracing/logger.ts";
import { aiAnswers } from "../../tracing/metrics.ts";

const KEEP_SECONDS = 30 * 24 * 60 * 60;
const LEAST_SIMILARITY = 0.8; // only finds candidates, meanTheSame() decides

export const hashOf = (...parts: unknown[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");

/** The cache only saves money. Whatever goes wrong with it, the caller carries on as if nothing was stored. */
async function orNothing<T, Nothing>(task: () => Promise<T>, nothing: Nothing): Promise<T | Nothing> {
  if (!redis.isReady) return nothing;
  try {
    return await task();
  } catch (error) {
    log.warn("Skipped the AI answer cache", {}, error);
    return nothing;
  }
}

export const findExact = (userId: number, key: string) => orNothing(async () => parse(await answers.readAnswer(userId, key)), undefined);

export const store = (userId: number, key: string, answer: unknown) => orNothing(() => answers.writeAnswer(userId, key, JSON.stringify(answer), KEEP_SECONDS), undefined);

/** This user's answer to a question that means the same and had exactly the same surroundings. */
export const findByMeaning = (userId: number, question: string, surroundings: string) => orNothing(async () => {
  const [vector] = await embed([question]);
  for (const earlier of await questions.closestAiQuestions(userId, vector, surroundings, LEAST_SIMILARITY)) {
    if (!meanTheSame(earlier.question, question)) continue;
    const answer = parse(await answers.readAnswer(userId, earlier.key));
    if (answer !== undefined) return answer;
  }
  return undefined;
}, undefined);

export const storeForMeaning = (userId: number, answered: (questions.AiQuestion & { answer: unknown })[]) => orNothing(async () => {
  for (const { key, answer } of answered) await answers.writeAnswer(userId, key, JSON.stringify(answer), KEEP_SECONDS);
  const vectors = await embed(answered.map((item) => item.question));
  await questions.saveAiQuestions(userId, answered.map(({ answer: _, ...item }, index) => ({ ...item, vector: vectors[index] })), KEEP_SECONDS);
}, undefined);

export const count = (userId: number, what: "reused" | "sent", by = 1) => {
  aiAnswers.inc({ source: what === "sent" ? "provider" : "used again" }, by);
  return orNothing(() => answers.count(userId, what, by), undefined);
};
export const readCounts = (userId: number) => orNothing(() => answers.readCounts(userId), undefined);

/** Unlike the rest, this reports a failure, because the user asked for it. */
export async function clear(userId: number) {
  await answers.deleteAnswers(userId);
  await questions.deleteAiQuestions(userId);
}

export const prepare = () => orNothing(questions.prepareAiQuestions, undefined);

function parse(text: string | null): unknown {
  return text === null ? undefined : JSON.parse(text);
}
