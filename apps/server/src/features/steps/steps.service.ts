import { randomUUID } from "node:crypto";
import { STEP_KINDS, STEP_STATUSES, type StartedStep, type Step, type StepKind } from "@jobpilot/contracts";
import { environment } from "../../config/environment.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import type { Topic } from "../../integrations/kafka/topics.ts";
import { announceWork, publish } from "../../live-updates/live-updates.ts";
import { currentContext, newTrace } from "../../tracing/context.ts";
import { oldestOutboxSeconds, stepCount } from "../../tracing/metrics.ts";
import { getSystemSettings } from "../settings/system-settings.service.ts";
import * as outbox from "./outbox.repository.ts";
import * as repository from "./steps.repository.ts";
import { decide, MOST_ATTEMPTS, topicOf, type Decision } from "./steps.rules.ts";

export type { Due } from "./outbox.repository.ts";
export type ClaimedStep = repository.ClaimedStep;

/** Longer than a worker needs to extend it, so only one that has stopped loses it. */
const CLAIM_SECONDS = 120;
export const EXTEND_CLAIMS_MS = 30_000;
const LOST_AFTER_SECONDS = 600;
/** Work that a user watches has a few places of its own, whatever else is queued. */
const PRIORITY_PLACES = 4;
const BACKGROUND_PLACES = 2;
const MOST_LISTED = 100;

export interface NewStep { kind: StepKind; userId: number | null; applicationId?: number; input?: object; /** A user is watching. */ urgent?: boolean; delaySeconds?: number }

/** Creates steps together with their outbox records. Call it in the transaction of the change they belong to. */
export async function addSteps(steps: NewStep[]): Promise<number[]> {
  if (!steps.length) return [];
  const trace = currentContext().trace ?? newTrace();
  return inTransaction(async () => {
    const ids = await repository.addSteps(steps.map(({ kind, userId, applicationId = null, input = null, urgent }) => ({ kind, userId, applicationId, input, trace, topic: topicOf(kind, urgent) })));
    for (const [index, id] of ids.entries()) if (steps[index].delaySeconds) await outbox.enqueue([id], steps[index].delaySeconds);
    await outbox.enqueue(ids.filter((_, index) => !steps[index].delaySeconds));
    announceWork();
    return ids;
  });
}

/** Starts work that a user follows on screen. */
export async function startStep(step: NewStep & { userId: number }): Promise<StartedStep> {
  return { step: (await addSteps([step]))[0] };
}

export async function getStep(userId: number, id: number): Promise<Step> {
  const step = await repository.readStep(userId, id);
  if (!step) throw new UserFacingError("This work no longer exists. Start it again.", 404);
  return step;
}

const announce = ({ userId, applicationId }: ClaimedStep) => { if (userId && !applicationId) publish({ type: "changed", what: "steps" }, userId); };

/** While this transaction is open, no work is handed out. */
export const holdWork = outbox.takeTurns;

// What the publisher uses.

/** Hands out as many due steps of a topic as the limits allow, across all programs. */
export async function takeDue(topic: Topic): Promise<outbox.Due[]> {
  const { workers, aiSteps } = await getSystemSettings();
  return inTransaction(async () => {
    await outbox.takeTurns();
    const places = topic === "forms" ? await outbox.formPlacesLeft(workers)
      : { "ai-requests": aiSteps, "ai-priority": PRIORITY_PLACES, background: BACKGROUND_PLACES }[topic] - (await outbox.countSent(topic));
    return outbox.takeDue(topic, places, workers + aiSteps);
  });
}
export const confirmPublished = outbox.markPublished;
export const returnUnpublished = outbox.giveBack;

/** Takes back steps whose worker stopped. `onFailed` is told about those that used up their attempts. */
export async function takeBackExpired(onFailed: (step: ClaimedStep, reason: string) => Promise<void>) {
  await inTransaction(async () => {
    for (const step of await repository.readExpired()) {
      if (step.attempts < MOST_ATTEMPTS) {
        await repository.markRetrying(step, "The program stopped while working on this.", "Stopped");
        await outbox.enqueue([step.id]);
      } else {
        const reason = "JobPilot stopped several times while working on this.";
        await repository.markFailed(step, reason, "Stopped");
        await onFailed(step, reason);
      }
      announce(step);
    }
  });
}

export async function resendLost() {
  await inTransaction(async () => outbox.enqueue(await repository.takeBackLost(LOST_AFTER_SECONDS)));
}

export async function endWaiting(which: Parameters<typeof repository.endWaiting>[0]) {
  await inTransaction(async () => {
    const steps = await repository.endWaiting(which);
    await outbox.enqueue(steps);
    if (steps.length) announceWork();
  });
}

export const forgetOldSteps = repository.forgetOld;

// What the consumers use.

export const claimStep = (id: number) => repository.claim(id, randomUUID(), CLAIM_SECONDS);
export const extendClaims = (steps: ClaimedStep[]) => repository.extendClaims(steps.map(({ claim }) => claim), CLAIM_SECONDS);

/** The step was given to another worker in the meantime. Nothing of this one may be saved. */
export class LostClaim extends Error {}

/** Saves the result and what follows from it, all or nothing, and only for the worker that still holds the step. */
export async function finishStep(step: ClaimedStep, result?: unknown, save?: () => Promise<void>) {
  await inTransaction(async () => {
    if (!(await repository.finish(step, result))) throw new LostClaim();
    await save?.(); // may add the next step
    announce(step);
    announceWork();
  });
}

/** After an error: waits, tries again later or gives up. `also` records that on what the step belongs to. */
export async function putOffStep(step: ClaimedStep, error: unknown, { reason, kind }: { reason: string; kind: string }, also: (decision: Decision) => Promise<void>): Promise<Decision> {
  const decision = decide(error, step.attempts, environment.firstPauseSeconds);
  await inTransaction(async () => {
    const held = decision.to === "waiting" ? await repository.markWaiting(step, reason, kind, decision.seconds)
      : decision.to === "retrying" ? await repository.markRetrying(step, reason, kind) : await repository.markFailed(step, reason, kind);
    if (!held) throw new LostClaim();
    if (decision.to === "retrying") await outbox.enqueue([step.id], decision.seconds);
    await also(decision);
    announce(step);
    announceWork();
  });
  return decision;
}

/** The program is being closed. Another one, or the next start, continues at once. */
export async function releaseStep(step: ClaimedStep) {
  await inTransaction(async () => { if (await repository.release(step)) await outbox.enqueue([step.id]); });
}

// Looking at problems, and starting again.

export const getWaitingReason = repository.readWaitingReason;

/** Continues where it failed. Returns whether there was a failed step. */
export async function restartStep(which: { id: number } | { applicationId: number }): Promise<boolean> {
  return inTransaction(async () => {
    const id = await repository.restart(which);
    if (!id) return false;
    await outbox.enqueue([id]);
    announceWork();
    return true;
  });
}
export const readFailedStep = repository.readFailed;
export const listFailedSteps = () => repository.listFailed(MOST_LISTED);

/** For monitoring. */
export async function measureSteps() {
  const [counts, oldest] = await Promise.all([repository.countSteps(), outbox.oldestDueSeconds()]);
  const found = new Map(counts.map(({ kind, status, count }) => [`${kind} ${status}`, count]));
  for (const kind of STEP_KINDS) for (const status of STEP_STATUSES) if (status !== "done") stepCount.set({ kind, status }, found.get(`${kind} ${status}`) ?? 0);
  oldestOutboxSeconds.set(oldest);
}
