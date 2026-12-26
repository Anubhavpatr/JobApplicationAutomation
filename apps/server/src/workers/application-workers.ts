import { UserFacingError } from "../errors/user-facing-error.ts";
import { claimNext, fail, putBack, recoverInterrupted, setWaitingFor } from "../features/applications/applications.service.ts";
import { getSystemSettings } from "../features/settings/system-settings.service.ts";
import { AiError } from "../integrations/ai/ai-provider.ts";
import { closeChrome, sharedChrome } from "../integrations/browser/shared-chrome.ts";
import { startLiveUpdates, subscribe } from "../live-updates/live-updates.ts";
import { explainError } from "./explain-error.ts";
import { prepareApplication } from "./prepare-application.ts";
import { submitApplication } from "./submit-application.ts";
import { newTrace, traced } from "../tracing/context.ts";
import { measureStep } from "../tracing/metrics.ts";
import { log } from "../tracing/logger.ts";

const LOOK_AGAIN_MS = 15_000;
const CLOSE_CHROME_AFTER_MS = 30_000;
const WAIT_AFTER_PROBLEM_MS = 90_000;
const SETUP_MISSING = 409;

class ChromeError extends Error {}

type Claimed = NonNullable<Awaited<ReturnType<typeof claimNext>>>;

/** Prepares queued applications and sends approved ones, side by side, as many as the system settings allow. Returns a function that stops it. */
export async function startApplicationWorkers(): Promise<() => Promise<void>> {
  const active = new Set<Promise<void>>();
  let stopped = false;
  let looking = false;
  let lookAgain = false;
  let waitUntil = 0; // for everyone, while Chrome does not start
  const userWaitsUntil = new Map<number, number>(); // while the AI provider refuses this user
  let idleSince = Date.now();

  async function look() {
    lookAgain = true;
    if (looking) return;
    looking = true;
    try {
      while (lookAgain && !stopped) {
        lookAgain = false;
        if (Date.now() < waitUntil) break;
        const { workers } = await getSystemSettings();
        while (active.size < workers && !stopped) {
          const waiting = [...userWaitsUntil].filter(([, until]) => Date.now() < until).map(([user]) => user);
          const claimed = await claimNext(waiting);
          if (!claimed) break;
          setWaitingFor(claimed.userId, null);
          const working: Promise<void> = workOn(claimed).finally(() => { active.delete(working); idleSince = Date.now(); void look(); });
          active.add(working);
        }
      }
      // Chrome uses a lot of memory, but starting it again for every approval would make the user wait.
      if (!active.size && !stopped && Date.now() - idleSince >= CLOSE_CHROME_AFTER_MS) await closeChrome();
    } catch (error) {
      log.error("Looking for queued applications failed", {}, error);
    } finally {
      looking = false;
      if (lookAgain && !stopped) void look(); // asked for while Chrome was closing
    }
  }

  const workOn = (claimed: Claimed) => traced({ trace: newTrace(), account: claimed.userId, application: claimed.id, step: claimed.state === "submitting" ? "submit" : "prepare" }, () => work(claimed));

  async function work(claimed: Claimed) {
    const { id, userId, state } = claimed;
    try {
      const browser = await sharedChrome().catch((error: Error) => { throw new ChromeError(error.message); });
      if (state === "submitting") await measureStep("submit", () => submitApplication(userId, id, browser, () => stopped));
      else await measureStep("prepare", () => prepareApplication(userId, id, browser));
    } catch (error) {
      if (stopped) return; // the next start continues it
      await report(claimed, error as Error).catch((problem) => log.error("An application could not be updated", {}, problem));
    }
  }

  async function report(claimed: Claimed, error: Error) {
    const { id, userId } = claimed;
    // With no Chrome all applications would fail, and with no key or a rate limit all of this user. So they wait, and this one goes back in the queue.
    if (error instanceof ChromeError || (error instanceof AiError && error.affectsAll) || (error instanceof UserFacingError && error.status === SETUP_MISSING)) {
      if (error instanceof ChromeError) waitUntil = Date.now() + WAIT_AFTER_PROBLEM_MS;
      else userWaitsUntil.set(userId, Date.now() + WAIT_AFTER_PROBLEM_MS);
      const reason = error instanceof ChromeError ? `Chrome could not be started: ${error.message}` : error.message;
      setWaitingFor(userId, reason);
      await putBack(claimed, reason);
      return;
    }
    if (!(error instanceof UserFacingError)) log.error("Preparing an application failed", {}, error);
    await fail(userId, id, explainError(error));
  }

  await startLiveUpdates();
  await recoverInterrupted();
  const unsubscribe = subscribe(({ what }, user) => {
    if (what === "settings" || what === "profile") { // the user may just have fixed the problem
      waitUntil = 0;
      if (user === null) userWaitsUntil.clear();
      else userWaitsUntil.delete(user);
    }
    if (what === "settings" || what === "profile" || what === "applications") void look();
  });
  const timer = setInterval(() => void look(), LOOK_AGAIN_MS);
  void look();
  return async () => {
    stopped = true;
    clearInterval(timer);
    unsubscribe();
    await closeChrome();
    await Promise.allSettled(active);
  };
}
