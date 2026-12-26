import { QdrantClient } from "@qdrant/js-client-rest";
import { environment } from "../../config/environment.ts";
import { callService } from "../../tracing/call-service.ts";

const TRIES = 3;
const PAUSE_MS = 200;
const client = new QdrantClient({ url: environment.qdrantUrl, checkCompatibility: false, timeout: 10_000 });

/** The connection broke, so there was no answer. Answers with an error status are something else. */
const isConnectionError = (error: unknown) => error instanceof TypeError && error.message === "fetch failed";

/**
 * Qdrant closes connections that were idle, sometimes just when one is used again. Everything we ask of it gives the
 * same result when asked twice, so a broken connection is tried again instead of failing the work that needed it.
 */
async function withRetries<T>(task: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= TRIES || !isConnectionError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS * attempt));
    }
  }
}

export const qdrant = new Proxy(client, {
  get(target, name) {
    const member: unknown = Reflect.get(target, name);
    return typeof member === "function" ? (...values: unknown[]) => withRetries(() => callService({ service: "qdrant", operation: String(name) }, async () => member.apply(target, values))) : member;
  },
});
