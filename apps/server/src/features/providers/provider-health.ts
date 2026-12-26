import type { ProviderId } from "@jobpilot/contracts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { AiError } from "../../integrations/ai/ai-provider.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { traced } from "../../tracing/context.ts";
import { log } from "../../tracing/logger.ts";
import { providerWorks } from "../../tracing/metrics.ts";
import * as repository from "./providers.repository.ts";
import { afterCheck, afterFailure, type Status } from "./providers.rules.ts";
import { connectFor, listSharedProviders } from "./providers.service.ts";
import { STARTING_MODELS } from "./starting-models.ts";

interface Key { provider: ProviderId; userId: number | null }

const EVERY_MS = 5 * 60_000;
const SOON_MS = 10_000;
const MOST_AT_ONCE = 20;

let started = false;
let soon: NodeJS.Timeout | undefined;

/** Checks after a failure or a new key, without waiting for the next regular time. Does nothing in programs that do not check. */
export function checkSoon(key?: Key) {
  if (!started) return;
  if (key) return void quietly(() => check(key));
  soon ??= setTimeout(() => { soon = undefined; void quietly(checkAll); }, SOON_MS);
}

/** Asks every provider with a key for its list of models, which costs nothing. All at once, so a slow one does not hold up the others (PROV-1). */
export async function checkAll() {
  const keys: Key[] = [...(await listSharedProviders()).map((provider) => ({ provider, userId: null })), ...await repository.listOwnProviders()];
  for (let start = 0; start < keys.length; start += MOST_AT_ONCE) await Promise.all(keys.slice(start, start + MOST_AT_ONCE).map((key) => quietly(() => check(key))));
}

async function check({ provider, userId }: Key) {
  const earlier = (await repository.readStatuses(userId)).find((status) => status.provider === provider && status.userId === userId);
  let next: Status;
  let reason: string | null = null;
  let offered: string[] | undefined;
  try {
    const connection = await connectFor(provider, userId);
    if (!connection) return;
    offered = await connection.listModels();
    next = afterCheck(earlier);
    if (next === earlier) reason = earlier.reason;
  } catch (error) {
    if (!(error instanceof UserFacingError)) throw error;
    next = afterFailure(earlier, error instanceof AiError ? error.kind : "unreachable");
    reason = error.message;
  }
  await repository.writeStatus(provider, userId, next, reason, offered);
  if (userId === null) providerWorks.set({ provider }, next.state === "failing" ? 0 : 1);
  if (next.state !== earlier?.state) publish({ type: "changed", what: "providers" }, userId);
}

const quietly = (task: () => Promise<void>) => traced({}, () => task().catch((error) => log.warn("An AI provider could not be checked", {}, error)));

/** Starts the regular checks. Only the program with the dashboard does this. */
export function startProviderHealth(): () => void {
  started = true;
  const timer = setInterval(() => void quietly(checkAll), EVERY_MS);
  void quietly(checkAll);
  return () => { started = false; clearInterval(timer); clearTimeout(soon); soon = undefined; };
}

/** Fills the list of models at the very first start. Afterwards it belongs to the admin. */
export async function prepareModels() {
  if (!(await repository.readModels()).length) await repository.writeModels(STARTING_MODELS);
}
