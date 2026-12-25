import { UserFacingError } from "../errors/user-facing-error.ts";
import { claimNext, fail, isPaused, putBack, recoverInterrupted, releaseAnswered, setWaitingFor } from "../features/applications/applications.service.ts";
import { getSettings } from "../features/settings/settings.service.ts";
import { AiError } from "../integrations/ai/ai-provider.ts";
import { closeChrome, sharedChrome } from "../integrations/browser/shared-chrome.ts";
import { subscribe } from "../live-updates/live-updates.ts";
import { prepareApplication } from "./prepare-application.ts";

const LOOK_AGAIN_MS = 15_000;
const WAIT_AFTER_PROBLEM_MS = 90_000;
const SETUP_MISSING = 409;

class ChromeError extends Error {}

/** Prepares queued applications side by side, as many as the settings allow. Returns a function that stops it. */
export async function startApplicationWorkers(): Promise<() => Promise<void>> {
  const active = new Set<Promise<void>>();
  let stopped = false;
  let looking = false;
  let lookAgain = false;
  let waitUntil = 0;

  async function look() {
    lookAgain = true;
    if (looking) return;
    looking = true;
    try {
      while (lookAgain && !stopped) {
        lookAgain = false;
        if (Date.now() < waitUntil || (await isPaused())) break;
        const { workers } = await getSettings();
        while (active.size < workers && !stopped) {
          const id = await claimNext();
          if (!id) break;
          setWaitingFor(null);
          const work: Promise<void> = prepare(id).finally(() => { active.delete(work); void look(); });
          active.add(work);
        }
      }
      if (!active.size && !stopped) await closeChrome(); // it uses a lot of memory
    } catch (error) {
      console.error("Looking for queued applications failed:", error);
    } finally {
      looking = false;
      if (lookAgain && !stopped) void look(); // asked for while Chrome was closing
    }
  }

  async function prepare(id: number) {
    try {
      const browser = await sharedChrome().catch((error: Error) => { throw new ChromeError(error.message); });
      await prepareApplication(id, browser);
    } catch (error) {
      if (stopped) return; // the next start continues it
      await report(id, error as Error).catch((problem) => console.error(`Application ${id} could not be updated:`, problem));
    }
  }

  async function report(id: number, error: Error) {
    // With no key, no Chrome or a rate limit, all of them would fail. So everything waits, and this one goes back in the queue.
    if (error instanceof ChromeError || (error instanceof AiError && error.affectsAll) || (error instanceof UserFacingError && error.status === SETUP_MISSING)) {
      waitUntil = Date.now() + WAIT_AFTER_PROBLEM_MS;
      const reason = error instanceof ChromeError ? `Chrome could not be started: ${error.message}` : error.message;
      setWaitingFor(reason);
      await putBack(id, reason);
      return;
    }
    if (!(error instanceof UserFacingError)) console.error(`Application ${id} failed:`, error);
    await fail(id, error instanceof UserFacingError ? error.message : explain(error));
  }

  await recoverInterrupted();
  await releaseAnswered();
  const unsubscribe = subscribe(({ what }) => {
    if (what === "settings" || what === "profile") waitUntil = 0; // the user may just have fixed the problem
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

function explain(error: Error): string {
  if (/No application form was found/.test(error.message)) return "No application form was found on the page. The job may have been closed.";
  if (/Timeout|net::|ERR_/i.test(error.message)) return "The application form could not be opened. Try again later.";
  if (/closed|crashed/i.test(error.message)) return "Chrome stopped while preparing this. Try again.";
  return "Something unexpected went wrong. The backend's window shows the details.";
}
