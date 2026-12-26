import { claimNext, putBack, recoverInterrupted, returnToReview } from "../features/applications/applications.service.ts";
import { getSystemSettings } from "../features/settings/system-settings.service.ts";
import { ChromeError, withChrome } from "../integrations/browser/shared-chrome.ts";
import { onWork, startLiveUpdates, subscribe } from "../live-updates/live-updates.ts";
import { newTrace, traced } from "../tracing/context.ts";
import { log } from "../tracing/logger.ts";
import { measureStep } from "../tracing/metrics.ts";
import { explainError } from "./explain-error.ts";
import { submitApplication } from "./submit-application.ts";

const LOOK_AGAIN_MS = 15_000;
const WAIT_AFTER_PROBLEM_MS = 90_000;

type Claimed = NonNullable<Awaited<ReturnType<typeof claimNext>>>;

/**
 * Sends approved applications, side by side, as many as the system settings allow. They are claimed from Postgres and never
 * through Kafka, because sending must not happen twice (STEP-6). Returns a function that stops it.
 */
export async function startApplicationWorkers(): Promise<() => Promise<void>> {
  const active = new Set<Promise<void>>();
  let stopped = false;
  let looking = false;
  let lookAgain = false;
  let waitUntil = 0; // while Chrome does not start

  async function look() {
    lookAgain = true;
    if (looking) return;
    looking = true;
    try {
      while (lookAgain && !stopped) {
        lookAgain = false;
        if (Date.now() < waitUntil) break;
        const { workers } = await getSystemSettings();
        for (let claimed = await claimNext(workers); claimed; claimed = stopped ? undefined : await claimNext(workers)) {
          const working: Promise<void> = workOn(claimed).finally(() => { active.delete(working); void look(); });
          active.add(working);
        }
      }
    } catch (error) {
      if (!stopped) log.error("Looking for approved applications failed", {}, error);
    } finally {
      looking = false;
      if (lookAgain && !stopped && Date.now() >= waitUntil) void look();
    }
  }

  const workOn = (claimed: Claimed) => traced({ trace: newTrace(), account: claimed.userId, application: claimed.id, step: "submit" }, async () => {
    const { id, userId } = claimed;
    try {
      await measureStep("submit", () => withChrome((browser) => submitApplication(userId, id, browser, () => stopped)));
    } catch (error) {
      if (stopped) return; // the next start continues it
      const update = error instanceof ChromeError ? waitForChrome(claimed, error) : returnToReview(userId, id, `Nothing was sent. ${explainError(error)}`);
      await update.catch((problem: unknown) => log.error("An application could not be updated", {}, problem));
    }
  });

  /** Without Chrome all of them would fail, so they wait. */
  async function waitForChrome(claimed: Claimed, error: ChromeError) {
    waitUntil = Date.now() + WAIT_AFTER_PROBLEM_MS;
    log.warn("Chrome could not be started, so sending waits", {}, error);
    await putBack(claimed, error.message);
  }

  await startLiveUpdates();
  await recoverInterrupted();
  const stops = [
    onWork(() => void look()), // a form step may have ended and left a place
    subscribe(({ what }) => {
      if (what === "settings") waitUntil = 0;
      if (what === "settings" || what === "applications") void look();
    }),
  ];
  const timer = setInterval(() => void look(), LOOK_AGAIN_MS);
  void look();
  return async () => {
    stopped = true;
    clearInterval(timer);
    for (const stop of stops) stop();
    await Promise.allSettled(active);
  };
}
