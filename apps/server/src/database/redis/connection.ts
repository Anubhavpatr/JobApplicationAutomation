import { createClient } from "redis";
import { environment } from "../../config/environment.ts";

const LONGEST_START_WAIT_MS = 3_000;
const LONGEST_RETRY_WAIT_MS = 30_000;

/** Commands fail at once while Redis is away, instead of waiting for it. Its users treat that as "nothing stored". */
export const redis = createClient({
  url: environment.redisUrl,
  disableOfflineQueue: true,
  commandOptions: { timeout: 2_000, rejectInFlight: true },
  socket: { connectTimeout: LONGEST_START_WAIT_MS, reconnectStrategy: (retries) => Math.min(500 * 2 ** retries, LONGEST_RETRY_WAIT_MS) },
});

let reported = false;
redis.on("error", (error: Error) => {
  if (!reported) console.warn("The AI answer cache is not available, so AI requests go to the provider:", error.message || (error as NodeJS.ErrnoException).code);
  reported = true;
});
redis.on("ready", () => { reported = false; });

/** Gives Redis a moment to answer. The application starts without it, and it joins in whenever it is back. */
export async function connectRedis() {
  const connecting = redis.connect().catch(() => undefined);
  let timer: ReturnType<typeof setTimeout>;
  await Promise.race([connecting, new Promise((resolve) => { timer = setTimeout(resolve, LONGEST_START_WAIT_MS); })]);
  clearTimeout(timer!);
}

export const disconnectRedis = () => redis.destroy();
