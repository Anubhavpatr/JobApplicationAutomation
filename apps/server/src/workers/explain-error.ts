import { UserFacingError } from "../errors/user-facing-error.ts";
import { ChromeError } from "../integrations/browser/shared-chrome.ts";
import { EmailError } from "../integrations/email/smtp.ts";
import { currentContext } from "../tracing/context.ts";

/** Says in plain words why work on a form stopped. */
export function explainError(error: unknown): string {
  if (error instanceof UserFacingError || error instanceof ChromeError || error instanceof EmailError) return error.message;
  if (!(error instanceof Error)) return unexpected();
  if (/No application form was found/.test(error.message)) return "No application form was found on the page. The job may have been closed.";
  if (/Timeout|net::|ERR_/i.test(error.message)) return "The application form could not be opened. Try again later.";
  if (/closed|crashed/i.test(error.message)) return "Chrome stopped while working on this. Try again.";
  return unexpected();
}

const unexpected = () => `Something unexpected went wrong. Problem number: ${currentContext().trace ?? "none"}`;
