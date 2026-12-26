import { AiError, type AiProblem } from "../../integrations/ai/ai-provider.ts";
import { TooExpensive } from "../plans/allowance.rules.ts";
import type { Candidate } from "./providers.rules.ts";

const MOST_ATTEMPTS = 4;
const MOST_MS = 5 * 60_000;
const LONGEST_ATTEMPT_MS = 3 * 60_000;

/** Another provider can help with these. An unusable reply, or a request stopped by our own checks, goes to the user instead. */
const SWITCHES: AiProblem[] = ["key", "limit", "credit", "unreachable", "provider", "request"];

interface Options<C extends Candidate> {
  onFailure(candidate: C, error: AiError): Promise<void>;
  /** Only for when a better model of the same provider was too expensive, not for when the provider failed. */
  isSpare?(candidate: C): boolean;
  mostMs?: number;
}

/**
 * Tries the candidates one after another until one answers, within a number of attempts and a total time. One that is too
 * expensive for what is left of the allowance was not asked, so it is passed over and does not count.
 */
export async function tryInOrder<C extends Candidate, T>(candidates: C[], ask: (candidate: C, timeoutMs: number) => Promise<T>, { onFailure, isSpare, mostMs = MOST_MS }: Options<C>): Promise<{ result: T; candidate: C }> {
  const end = performance.now() + mostMs;
  let last: AiError | undefined;
  let tooExpensive: TooExpensive | undefined;
  let attempts = 0;
  const wantCheaper = new Set<Candidate["provider"]>();
  for (const candidate of candidates) {
    if (isSpare?.(candidate) && !wantCheaper.has(candidate.provider)) continue;
    const left = end - performance.now();
    if (left <= 0 || attempts === MOST_ATTEMPTS) break;
    try {
      return { result: await ask(candidate, Math.min(left, LONGEST_ATTEMPT_MS)), candidate };
    } catch (error) {
      if (error instanceof TooExpensive) {
        tooExpensive = error;
        wantCheaper.add(candidate.provider);
        continue;
      }
      attempts++;
      wantCheaper.delete(candidate.provider);
      if (!(error instanceof AiError) || !SWITCHES.includes(error.kind)) throw error;
      await onFailure(candidate, error);
      last = error;
    }
  }
  throw last ?? tooExpensive ?? new AiError("No AI provider is available right now.", "unreachable");
}
