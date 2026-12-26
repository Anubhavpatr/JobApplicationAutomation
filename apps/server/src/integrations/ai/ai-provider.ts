import type { z } from "zod";
import { UserFacingError } from "../../errors/user-facing-error.ts";

export interface AiRequest<T> {
  model: string;
  schema: z.ZodType<T>;
  system: string;
  /** Material that many requests share, such as the resume. It is sent before the input, so providers can charge less for it. */
  context?: string;
  input: string;
}

export interface AiProvider {
  /** Returns data that has been checked against the schema. */
  ask<T>(request: AiRequest<T>): Promise<T>;
  listModels(): Promise<string[]>;
}

/** `name` is how measurements call the provider. */
export interface AiConnection { name: string; apiKey?: string; baseUrl?: string }

export class AiError extends UserFacingError {
  /** `affectsAll` marks problems with the provider itself, such as a rate limit. Every other request would fail too. */
  constructor(message: string, readonly affectsAll = false) { super(message, 502); }
}
