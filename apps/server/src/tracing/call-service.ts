import { openTransaction } from "../database/postgres/transaction.ts";
import { currentContext } from "./context.ts";
import { log } from "./logger.ts";
import { callSeconds, type Outcome } from "./metrics.ts";

interface Call { service: string; operation: string; timeoutMs?: number }
interface HttpCall extends Call { /** Tells the other side the tracing number, so that it can be asked about it. Not for sites that only publish pages. */ passTrace?: boolean; /** Sends it, instead of the usual fetch. */ through?: typeof fetch }

const isTimeout = (error: unknown) => error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

/**
 * Every call to something outside this program goes through here: it is measured, logged, ends in time, and is refused while a
 * database transaction is open, because a slow answer would hold locks that others wait for.
 */
export async function callService<T>({ service, operation, timeoutMs = 30_000 }: Call, task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (openTransaction()) throw new Error(`No outgoing call inside a transaction (${service}, ${operation})`);
  const started = performance.now();
  const done = (outcome: Outcome, error?: unknown) => {
    const milliseconds = performance.now() - started;
    callSeconds.observe({ service, operation, outcome }, milliseconds / 1000);
    // Whoever handles the problem logs it as one. Here it is only part of the trail.
    log.debug("Called another service", { service, operation, status: outcome, durationMs: Math.round(milliseconds) }, error);
  };
  try {
    const result = await task(AbortSignal.timeout(Math.ceil(timeoutMs)));
    done(result instanceof Response && !result.ok ? (result.status >= 500 ? "failed" : "refused") : "ok");
    return result;
  } catch (error) {
    done(isTimeout(error) ? "timeout" : "failed", error);
    throw error;
  }
}

/** The same for plain HTTP. The time limit also covers reading the reply. */
export const fetchFrom = ({ passTrace, through = fetch, ...call }: HttpCall, url: string | URL, init: RequestInit = {}): Promise<Response> => callService(call, (signal) => {
  const headers = new Headers(init.headers);
  const { trace } = currentContext();
  if (passTrace && trace) headers.set("x-request-id", trace);
  return through(url, { ...init, headers, signal });
});
