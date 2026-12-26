import type { z } from "zod";
import { UserFacingError } from "../../errors/user-facing-error.ts";

export interface AiRequest<T> {
  model: string;
  schema: z.ZodType<T>;
  system: string;
  /** Material that many requests share, such as the resume. It is sent before the input, so providers can charge less for it. */
  context?: string;
  input: string;
  /** The longest reply that is paid for, including what the model thinks before it. */
  maxTokens: number;
  timeoutMs: number;
}

/** What a request used, as the provider counts it. */
export interface TokenUse {
  /** Sent, and neither read from nor written to the provider's cache. */
  input: number;
  cached: number;
  written: number;
  output: number;
}
export const NO_USE: TokenUse = { input: 0, cached: 0, written: 0, output: 0 };
export interface AiReply<T> { data: T; use: TokenUse }

export interface AiProvider {
  /** Returns data that has been checked against the schema. */
  ask<T>(request: AiRequest<T>): Promise<AiReply<T>>;
  /** Costs nothing, so it also shows whether the provider can be reached and accepts the key. */
  listModels(): Promise<string[]>;
}

/** `name` is how measurements call the provider. `fetch` replaces the usual way to send, for addresses that users enter. */
export interface AiConnection { name: string; apiKey?: string; baseUrl?: string; fetch?: typeof fetch }

/**
 * What went wrong. The first five concern the provider, so every other request would fail too. `request`: it refused this request,
 * for example because it does not know the model. `reply`: the answer cannot be used. `stopped`: our own checks did not let it through.
 */
export type AiProblem = "key" | "limit" | "credit" | "unreachable" | "provider" | "request" | "reply" | "stopped";
const OF_PROVIDER: AiProblem[] = ["key", "limit", "credit", "unreachable", "provider"];

export class AiError extends UserFacingError {
  /** `use` is what an answer cost that cannot be used. */
  constructor(message: string, readonly kind: AiProblem, readonly use: TokenUse = NO_USE) { super(message, 502); }
  get affectsAll() { return OF_PROVIDER.includes(this.kind); }
}
