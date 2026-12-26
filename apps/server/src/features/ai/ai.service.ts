import type { AiReuse, ProviderChoice } from "@jobpilot/contracts";
import { z } from "zod";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { AiError, NO_USE, type TokenUse } from "../../integrations/ai/ai-provider.ts";
import { currentContext } from "../../tracing/context.ts";
import { log } from "../../tracing/logger.ts";
import { aiCost, aiRequests, aiSwitches } from "../../tracing/metrics.ts";
import { checkInput, type CheckedInput, type RequestParts } from "../guardrails/check-input.ts";
import { checkOutput } from "../guardrails/check-output.ts";
import { highestCost } from "../plans/allowance.rules.ts";
import { reserve, settle } from "../plans/allowance.service.ts";
import { tryInOrder } from "../providers/failover.ts";
import type { Candidate } from "../providers/providers.rules.ts";
import { getWays, noWay, type Ways } from "../providers/providers.service.ts";
import { getSettings } from "../settings/settings.service.ts";
import { addUse, type Purpose } from "./ai-use.repository.ts";
import { costOf } from "./cost.ts";
import * as stored from "./stored-answers.ts";

/** The longest replies, including what a model thinks first. They limit what one request can cost. */
const MOST_TOKENS = { short: 6_000, long: 20_000 };

interface Request<T> extends RequestParts {
  purpose: Purpose;
  schema: z.ZodType<T>;
  length?: keyof typeof MOST_TOKENS;
  /** Text from outside that the reply may repeat word for word, such as an option of a form. */
  mayRepeat?: string[];
}
interface AskOptions { /** Asks again even if the same was asked before. */ fresh?: boolean; /** Another provider or model, for this request only. */ choice?: ProviderChoice; /** How long all attempts together may take, if a user waits on screen. */ mostMs?: number }

export interface Answered<T> { data: T; provider: Candidate["provider"]; model: string; /** Whether another provider was meant to answer. */ switched: boolean }

/** Asks for one user, with whichever provider is best right now. The only way to the AI, so no feature can skip its checks (GRD-1). */
export async function askAi<T>(userId: number, request: Request<T> & AskOptions): Promise<T> {
  return (await askAiAndTell(userId, request)).data;
}

/** The same, and tells which model answered. A request identical to an earlier one is not sent again, unless it is `fresh`. */
export async function askAiAndTell<T>(userId: number, { fresh = false, choice, mostMs, ...request }: Request<T> & AskOptions): Promise<Answered<T>> {
  const { ways, first, reuse } = await prepare(userId, choice);
  const { instructions, material, untrusted, task } = request;
  const key = stored.hashOf(ways.identityOf(first), instructions, material, z.toJSONSchema(request.schema), untrusted, task);
  const switched = first !== ways.all[0];
  if (reuse && !fresh) {
    const found = request.schema.safeParse(await stored.findExact(userId, key));
    if (found.success) {
      await stored.count(userId, "reused");
      await record(userId, request, first, { outcome: "ok", switched, reused: true, suspicious: checkInput(request).suspicious });
      return { data: found.data, ...first, switched };
    }
  }
  const { data, candidate } = await send(userId, request, ways, mostMs);
  if (reuse && !choice && candidate === first) await stored.store(userId, key, data);
  return { data, provider: candidate.provider, model: candidate.model, switched: candidate !== ways.all[0] };
}

interface EachRequest<T> extends Pick<Request<T>, "purpose" | "schema" | "instructions" | "mayRepeat"> {
  /** The user's words. Together with the question they decide the answer, which is reused only while they stay the same. */
  material: string;
  /** `details` is what must match exactly for a question, such as its options. */
  questions: { question: string; details?: string }[];
}

/**
 * Answers separate questions about the same material, reusing earlier answers to questions that mean the same.
 * Only the rest are sent, together in one request. Use it only where a question's wording and `material` fully
 * decide the answer, never for text written for one job. A question the AI skips gives undefined.
 */
export async function askAiEach<T>(userId: number, { purpose, schema, instructions, material, mayRepeat, questions }: EachRequest<T>): Promise<(T | undefined)[]> {
  const { ways, first, reuse } = await prepare(userId);
  const jsonSchema = z.toJSONSchema(schema);
  const items = questions.map(({ question, details = "" }) => {
    const surroundings = stored.hashOf(ways.identityOf(first), instructions, material, jsonSchema, details);
    return { question, details, surroundings, key: stored.hashOf(surroundings, question) };
  });
  const results: (T | undefined)[] = items.map(() => undefined);
  if (reuse) {
    for (const [index, item] of items.entries()) {
      const found = schema.safeParse(await stored.findExact(userId, item.key) ?? await stored.findByMeaning(userId, item.question, item.surroundings));
      if (found.success) results[index] = found.data;
    }
    const reused = results.filter((result) => result !== undefined).length;
    if (reused) await stored.count(userId, "reused", reused);
  }

  const missing = items.map((item, index) => ({ ...item, index })).filter(({ index }) => results[index] === undefined);
  if (!missing.length) return results;
  const { data, candidate } = await send(userId, {
    purpose, material, mayRepeat, length: "long",
    instructions: `${instructions}\nThere is a numbered list of separate questions. Answer each one on its own and give its number.`,
    schema: z.object({ answers: z.array(z.object({ number: z.int(), answer: schema })) }),
    untrusted: { "application form": JSON.stringify(missing.map(({ question, details }, position) => ({ number: position + 1, question, ...(details ? { details } : {}) }))) },
  }, ways);
  for (const { number, answer } of data.answers) if (missing[number - 1]) results[missing[number - 1].index] ??= answer;
  const answered = missing.flatMap(({ key, surroundings, question, index }) => (results[index] === undefined ? [] : [{ key, surroundings, question, answer: results[index] }]));
  if (reuse && candidate === first && answered.length) await stored.storeForMeaning(userId, answered);
  return results;
}

async function prepare(userId: number, choice?: ProviderChoice) {
  const [ways, settings] = await Promise.all([getWays(userId, choice), getSettings(userId)]);
  const first = ways.available[0] ?? ways.all[0];
  if (!first) throw noWay(ways.unpaid);
  return { ways, first, reuse: settings.reuseAiAnswers };
}

/** Sends a checked request to the best provider, and to the next one if that fails. */
async function send<T>(userId: number, request: Request<T>, ways: Ways, mostMs?: number): Promise<{ data: T; candidate: Candidate }> {
  const input = checkInput(request);
  await stored.count(userId, "sent");
  const { result, candidate } = await tryInOrder(ways.withSpare, (way, timeoutMs) => askOne(userId, request, input, ways, way, timeoutMs), {
    onFailure: ways.fail, isSpare: (way) => !ways.available.includes(way), mostMs,
  });
  if (candidate !== ways.all[0]) aiSwitches.inc({ from: ways.all[0].provider, to: candidate.provider });
  return { data: result, candidate };
}

/** One provider. A reply that cannot be used gets one more try, and then goes to the user (GRD-3). */
async function askOne<T>(userId: number, request: Request<T>, input: CheckedInput, ways: Ways, candidate: Candidate, timeoutMs: number): Promise<T> {
  const end = performance.now() + timeoutMs;
  const known = [request.material, request.task, ...(request.mayRepeat ?? [])].filter(Boolean).join("\n");
  const maxTokens = MOST_TOKENS[request.length ?? "short"];
  const about = { switched: candidate !== ways.all[0], reused: false, suspicious: input.suspicious };
  for (let attempt = 1; ; attempt++) {
    let use = NO_USE;
    // With our keys, nothing is sent before its highest possible cost is set aside (PLAN-5).
    const price = candidate.ownKey ? undefined : ways.priceOf(candidate);
    const schema = JSON.stringify(z.toJSONSchema(request.schema));
    const reservation = price && await reserve(userId, highestCost([input.system, input.context, input.input, schema], maxTokens, price));
    let charged = 0;
    try {
      const provider = await ways.connect(candidate);
      const reply = await provider.ask({ model: candidate.model, schema: request.schema, system: input.system, context: input.context, input: input.input, maxTokens, timeoutMs: Math.max(end - performance.now(), 1) });
      use = reply.use;
      charged = price ? costOf(use, price) : 0;
      checkOutput(reply.data, { system: input.system, code: input.code, known });
      await record(userId, request, candidate, { ...about, outcome: "ok" }, use, ways);
      return reply.data;
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      if (use === NO_USE) use = error.use;
      charged = 0; // a failed request costs the user nothing
      await record(userId, request, candidate, { ...about, outcome: error.kind }, use, ways);
      if (error.kind !== "reply" || attempt === 2 || performance.now() > end) throw error;
      log.warn("An AI reply was not used, so the AI is asked once more", { provider: candidate.provider, reason: error.kind });
    } finally {
      if (reservation) await settle(userId, reservation, charged);
    }
  }
}

type Result = Pick<Parameters<typeof addUse>[0], "outcome" | "switched" | "reused" | "suspicious">;

async function record(userId: number, { purpose }: { purpose: Purpose }, candidate: Candidate, result: Result, use: TokenUse = NO_USE, ways?: Ways) {
  const price = ways?.priceOf(candidate);
  const cost = price ? costOf(use, price) : 0;
  if (!result.reused) {
    aiRequests.inc({ provider: candidate.provider, purpose, outcome: result.outcome });
    if (cost) aiCost.inc({ provider: candidate.provider, key: candidate.ownKey ? "own" : "shared" }, cost / 1_000_000);
  }
  if (result.suspicious.length) log.warn("Text from outside looks like orders to an AI", { reason: result.suspicious.join(", ") });
  await addUse({ userId, applicationId: currentContext().application, purpose, ...candidate, ...result, ...use, cost });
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
