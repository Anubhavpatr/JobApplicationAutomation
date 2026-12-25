import { findSubmitButton, isConfirmationPage, readOutcome, rememberForm } from "@jobpilot/form-engine";
import { ask } from "../lib/messages.ts";

const LOOK_EVERY_MS = 1_000;
const AFTER_PRESSING_MS = 30 * 60_000;
const ON_NEW_PAGE_MS = 20_000;

/**
 * Notices when the user presses Submit, and then when the site confirms it. It never presses anything itself.
 * After moving to another page, only the board's own confirmation address counts: a job advert can thank people too.
 */
export function watchSubmission(onResult: (error?: string) => void) {
  let timer: ReturnType<typeof setInterval> | undefined;

  function lookForConfirmation(during: number, earlierThanks: string[] = []) {
    clearInterval(timer);
    const { href } = location;
    const end = Date.now() + during;
    timer = setInterval(() => {
      if (Date.now() > end || (location.href !== href && !isConfirmationPage())) return clearInterval(timer);
      if (readOutcome(earlierThanks).state !== "confirmed") return;
      clearInterval(timer);
      ask("confirmed").then((counted) => { if (counted) onResult(); }, (error: Error) => onResult(error.message));
    }, LOOK_EVERY_MS);
  }

  function onPress(event: Event) {
    const button = findSubmitButton();
    if (!event.isTrusted || !button || !(event.target instanceof Node)) return;
    if (!button.contains(event.target) && !(event.type === "submit" && event.target.contains(button))) return;
    ask("pressed").catch((error: Error) => onResult(error.message));
    lookForConfirmation(AFTER_PRESSING_MS, rememberForm());
  }
  // Before the page's own code, which may leave at once. The second one covers the Enter key.
  document.addEventListener("click", onPress, true);
  document.addEventListener("submit", onPress, true);
  if (isConfirmationPage()) lookForConfirmation(ON_NEW_PAGE_MS);
}
