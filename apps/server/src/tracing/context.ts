import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";

/** What a piece of work is about. IDs only. */
export interface Context { trace: string; account?: number; application?: number; step?: string }

const current = new AsyncLocalStorage<Context>();

export const newTrace = () => randomBytes(8).toString("hex");
export const currentContext = (): Partial<Context> => current.getStore() ?? {};

/**
 * Runs a piece of work under a tracing number, which everything it starts takes over by itself. Work that belongs to
 * something larger keeps that number, unless `trace` names another. Only the start of new work creates one.
 */
export function traced<T>(details: Partial<Context>, task: () => T): T {
  const outer = currentContext();
  return current.run({ ...outer, ...details, trace: details.trace ?? outer.trace ?? newTrace() }, task);
}
