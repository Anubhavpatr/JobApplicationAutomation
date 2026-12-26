import { failApplication } from "../features/applications/preparing.service.ts";
import { confirmPublished, endWaiting, forgetOldSteps, resendLost, returnUnpublished, takeBackExpired, takeDue } from "../features/steps/steps.service.ts";
import { isKafkaReachable, send, startSending } from "../integrations/kafka/kafka.ts";
import { TOPICS } from "../integrations/kafka/topics.ts";
import { onWork, subscribe } from "../live-updates/live-updates.ts";
import { traced } from "../tracing/context.ts";
import { log } from "../tracing/logger.ts";

const LOOK_AGAIN_MS = 1_000;
const TIDY_MS = 5_000;
const FORGET_MS = 60 * 60_000;

/**
 * Sends due steps to Kafka, fairly and within the limits, and takes back what got lost on the way. Postgres is asked first, so
 * several publishers would not disturb each other. Returns a function that stops it.
 */
export function startPublisher(): () => Promise<void> {
  let stopped = false;
  let running: Promise<void> | undefined;
  let again = false;
  let tidiedAt = 0;
  let forgotAt = 0;

  function look() {
    again = true;
    running ??= (async () => {
      while (again && !stopped) {
        again = false;
        await traced({ step: "publish" }, publishDue).catch((error: unknown) => { if (!stopped) log.error("Sending steps to the queue failed", {}, error); });
      }
    })().finally(() => { running = undefined; });
  }

  async function publishDue() {
    if (Date.now() - tidiedAt >= TIDY_MS) {
      tidiedAt = Date.now();
      await takeBackExpired(async ({ applicationId, userId }, reason) => { if (applicationId) await failApplication(userId, applicationId, reason); });
      await resendLost();
      await endWaiting("due");
    }
    if (Date.now() - forgotAt >= FORGET_MS) {
      forgotAt = Date.now();
      await forgetOldSteps();
    }
    if (!isKafkaReachable()) return;
    await Promise.all(TOPICS.map(async (topic) => {
      const due = await takeDue(topic);
      if (!due.length) return;
      try {
        await send(topic, due.map(({ id, kind, trace }) => ({ step: id, kind, trace })));
      } catch (error) {
        await returnUnpublished(due);
        log.warn("Steps could not be sent to the queue, and stay due", { count: due.length }, error);
        return;
      }
      await confirmPublished(due);
      log.debug("Sent steps to the queue", { count: due.length, operation: topic });
    }));
  }

  const stopSending = startSending(look);
  const stops = [
    onWork(look),
    subscribe(({ what }, user) => {
      if (what === "settings" || what === "profile") void endWaiting({ user }).catch((error: unknown) => log.warn("Waiting steps could not continue yet", {}, error)); // the user may just have fixed the problem
      if (what === "applications" || what === "settings") look();
    }),
  ];
  const timer = setInterval(look, LOOK_AGAIN_MS);
  look();
  return async () => {
    stopped = true;
    clearInterval(timer);
    for (const stop of stops) stop();
    await running;
    await stopSending();
  };
}
