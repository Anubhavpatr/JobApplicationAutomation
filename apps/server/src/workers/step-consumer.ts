import { UserFacingError } from "../errors/user-facing-error.ts";
import { continueApplication, putBackApplication, failApplication, startWork } from "../features/applications/preparing.service.ts";
import { inTransaction } from "../database/postgres/transaction.ts";
import { claimStep, EXTEND_CLAIMS_MS, extendClaims, finishStep, LostClaim, putOffStep, releaseStep, type ClaimedStep } from "../features/steps/steps.service.ts";
import { receive } from "../integrations/kafka/kafka.ts";
import type { Topic } from "../integrations/kafka/topics.ts";
import { traced } from "../tracing/context.ts";
import { describeError, log } from "../tracing/logger.ts";
import { measureStep } from "../tracing/metrics.ts";
import { explainError } from "./explain-error.ts";
import { HANDLERS } from "./step-handlers.ts";

const LONGEST_STOP_MS = 5_000;

/** Receives the steps of these topics and does them. The publisher decides how many arrive. Returns a function that stops it. */
export function startStepConsumer(topics: readonly Topic[]): () => Promise<void> {
  const active = new Map<ClaimedStep, Promise<void>>();
  let stopped = false;

  async function take(id: number) {
    if (stopped) return;
    const step = await inTransaction(async () => {
      const claimed = await claimStep(id);
      if (!claimed?.applicationId || (await startWork(claimed.userId, claimed.applicationId))) return claimed;
      await finishStep(claimed); // skipped in the meantime, so there is nothing left to do
      return undefined;
    });
    if (step) active.set(step, work(step).finally(() => active.delete(step)));
  }

  const work = (step: ClaimedStep) => traced({ trace: step.trace, account: step.userId, application: step.applicationId ?? undefined, step: step.kind }, async () => {
    try {
      const done = await measureStep(step.kind, () => HANDLERS[step.kind](step));
      await finishStep(step, done?.result, done?.save);
      log.info("Finished a step", { attempt: step.attempts });
    } catch (error) {
      if (stopped) return; // it was released, and the next start continues it
      await putOff(step, error).catch((problem: unknown) => {
        if (problem instanceof LostClaim) log.warn("Another worker has this step now, so this result was not used");
        else log.error("A step could not be updated, and is taken back later", {}, problem);
      });
    }
  });

  async function putOff(step: ClaimedStep, error: unknown) {
    if (error instanceof LostClaim) throw error;
    const reason = explainError(error);
    const { error: name, code } = describeError(error);
    const decision = await putOffStep(step, error, { reason, kind: [name, code].filter(Boolean).join(" ") }, async ({ to }) => {
      if (!step.applicationId) return;
      if (to === "waiting") await putBackApplication(step.userId, step.applicationId, reason);
      else if (to === "failed") await failApplication(step.userId, step.applicationId, reason);
      else await continueApplication(step.userId, step.applicationId, `Trying again soon: ${reason}`);
    });
    (error instanceof UserFacingError ? log.info : log.warn)("A step did not finish", { status: decision.to, attempt: step.attempts }, error);
  }

  const stops = topics.map((topic) => receive(topic, ({ step }) => take(step)));
  const timer = setInterval(() => {
    if (active.size) void extendClaims([...active.keys()]).catch((error: unknown) => log.warn("Claims could not be extended", {}, error));
  }, EXTEND_CLAIMS_MS);
  return async () => {
    stopped = true;
    await Promise.all(stops.map((stop) => stop()));
    clearInterval(timer);
    // Released first, so whatever still finishes late cannot be saved twice.
    await Promise.all([...active.keys()].map((step) => releaseStep(step).catch(() => undefined)));
    await Promise.race([Promise.allSettled(active.values()), new Promise((resolve) => { setTimeout(resolve, LONGEST_STOP_MS).unref(); })]);
  };
}
