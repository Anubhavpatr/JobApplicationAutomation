import type { AiReuse } from "@jobpilot/contracts";
import { z } from "zod";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import type { AiRequest } from "../../integrations/ai/ai-provider.ts";
import { getSelectedAi } from "../settings/settings.service.ts";
import * as stored from "./stored-answers.ts";
import { log } from "../../tracing/logger.ts";

type Question<T> = Omit<AiRequest<T>, "model">;

/**
 * Asks for one user, with whichever provider and model are selected right now, so a switch applies to the next request. A request
 * identical to an earlier one is not sent again, unless `fresh` asks for a new answer.
 */
export async function askAi<T>(userId: number, { fresh = false, ...request }: Question<T> & { fresh?: boolean }): Promise<T> {
  const ai = await getSelectedAi(userId);
  const key = stored.hashOf(ai.identity, request.system, request.context, z.toJSONSchema(request.schema), request.input);
  if (ai.reuseAnswers && !fresh) {
    const found = request.schema.safeParse(await stored.findExact(userId, key));
    if (found.success) {
      await stored.count(userId, "reused");
      return found.data;
    }
  }
  await stored.count(userId, "sent");
  const answer = await ai.provider.ask({ ...request, model: ai.model });
  if (ai.reuseAnswers) await stored.store(userId, key, answer);
  return answer;
}

interface EachRequest<T> {
  schema: z.ZodType<T>;
  system: string;
  /** Everything the answers may depend on. They are reused only while this stays the same. */
  context: string;
  /** `details` is what must match exactly for a question, such as its options. */
  questions: { question: string; details?: string }[];
}

/**
 * Answers separate questions about the same material, reusing earlier answers to questions that mean the same.
 * Only the rest are sent, together in one request. Use it only where a question's wording and `context` fully
 * decide the answer, never for text written for one job. A question the AI skips gives undefined.
 */
export async function askAiEach<T>(userId: number, { schema, system, context, questions }: EachRequest<T>): Promise<(T | undefined)[]> {
  const ai = await getSelectedAi(userId);
  const jsonSchema = z.toJSONSchema(schema);
  const items = questions.map(({ question, details = "" }) => {
    const surroundings = stored.hashOf(ai.identity, system, context, jsonSchema, details);
    return { question, details, surroundings, key: stored.hashOf(surroundings, question) };
  });
  const results: (T | undefined)[] = items.map(() => undefined);
  if (ai.reuseAnswers) {
    for (const [index, item] of items.entries()) {
      const found = schema.safeParse(await stored.findExact(userId, item.key) ?? await stored.findByMeaning(userId, item.question, item.surroundings));
      if (found.success) results[index] = found.data;
    }
    const reused = results.filter((result) => result !== undefined).length;
    if (reused) await stored.count(userId, "reused", reused);
  }

  const missing = items.map((item, index) => ({ ...item, index })).filter(({ index }) => results[index] === undefined);
  if (!missing.length) return results;
  await stored.count(userId, "sent");
  const reply = await ai.provider.ask({
    model: ai.model, context,
    system: `${system}\nThe input is a numbered list of separate questions. Answer each one on its own and give its number.`,
    schema: z.object({ answers: z.array(z.object({ number: z.int(), answer: schema })) }),
    input: JSON.stringify(missing.map(({ question, details }, position) => ({ number: position + 1, question, ...(details ? { details } : {}) }))),
  });
  for (const { number, answer } of reply.answers) if (missing[number - 1]) results[missing[number - 1].index] ??= answer;
  const answered = missing.flatMap(({ key, surroundings, question, index }) => (results[index] === undefined ? [] : [{ key, surroundings, question, answer: results[index] }]));
  if (ai.reuseAnswers && answered.length) await stored.storeForMeaning(userId, answered);
  return results;
}

export async function getReuse(userId: number): Promise<AiReuse> {
  const counts = await stored.readCounts(userId);
  return { available: counts !== undefined, reused: counts?.reused ?? 0, sent: counts?.sent ?? 0 };
}

export async function clearStoredAnswers(userId: number) {
  await stored.clear(userId).catch((error) => {
    log.error("Could not clear the stored AI answers", {}, error);
    throw new UserFacingError("The stored answers could not be cleared, because the cache is not available. Check that Docker is running.", 503);
  });
}

export const prepareStoredAnswers = stored.prepare;
