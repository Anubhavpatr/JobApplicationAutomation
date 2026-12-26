import pg from "pg";
import { environment } from "../../config/environment.ts";
import { query } from "./connection.ts";

const CHANNEL = "jobpilot_events";
const RETRY_MS = 2_000;

/** Sent when the surrounding transaction commits, and to every program that listens, also in other containers. */
export const notify = (message: object) => query("select pg_notify($1, $2)", [CHANNEL, JSON.stringify(message)]);

/** Calls back for each message. Connects again by itself, and then says so, because messages may have been missed. Returns a function that stops it. */
export async function listen(onMessage: (message: unknown) => void, onConnectedAgain: () => void): Promise<() => Promise<void>> {
  let client: pg.Client | undefined;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function connect() {
    const next = new pg.Client({ connectionString: environment.databaseUrl, keepAlive: true });
    next.on("notification", ({ payload }) => { if (payload) onMessage(JSON.parse(payload)); });
    next.on("error", () => undefined); // "end" follows
    next.on("end", () => { if (!stopped && client === next) retry(); });
    await next.connect();
    await next.query(`listen ${CHANNEL}`);
    client = next;
  }
  function retry() {
    timer = setTimeout(() => connect().then(onConnectedAgain, () => { if (!stopped) retry(); }), RETRY_MS);
  }
  await connect();
  return async () => { stopped = true; clearTimeout(timer); await client?.end().catch(() => undefined); };
}
