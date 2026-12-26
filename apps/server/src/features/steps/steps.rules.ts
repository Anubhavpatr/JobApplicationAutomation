import type { StepKind, StepStatus } from "@jobpilot/contracts";
import { UnavailableError, UserFacingError } from "../../errors/user-facing-error.ts";
import { AiError } from "../../integrations/ai/ai-provider.ts";
import { ChromeError } from "../../integrations/browser/shared-chrome.ts";
import type { Topic } from "../../integrations/kafka/topics.ts";

/** The only changes of status that are allowed, as in section 6 of the spec. */
const NEXT: Record<StepStatus, StepStatus[]> = {
  pending: ["published"],
  published: ["processing", "pending"], // pending again if it got lost on the way
  processing: ["retrying", "waiting", "done", "failed"],
  retrying: ["processing", "failed"],
  waiting: ["pending"],
  done: [],
  failed: ["pending"],
};
export const canBecome = (from: StepStatus, to: StepStatus) => NEXT[from].includes(to);

const TOPIC: Record<StepKind, Topic> = {
  read_form: "forms", print_documents: "forms", fill_form: "forms",
  write_documents: "ai-requests", choose_answers: "ai-requests", suggest_titles: "ai-requests", suggest_answers: "ai-requests",
  read_resume: "ai-priority",
  send_email: "background", delete_account_data: "background", sync_subscription: "background",
};
/** `urgent` marks work that a user is watching. It has places of its own, so bulk work cannot hold it up. */
export const topicOf = (kind: StepKind, urgent = false): Topic => (urgent && TOPIC[kind] === "ai-requests" ? "ai-priority" : TOPIC[kind]);

export const MOST_ATTEMPTS = 5;
const WAIT_SECONDS = 90;
const SETUP_MISSING = 409;

/** The pause grows, so that a service in trouble is left alone: 5, 15, 45 and 135 seconds. */
export const pauseSeconds = (attempts: number, first = 5) => first * 3 ** (attempts - 1);

export type Decision = { to: "waiting" | "retrying"; seconds: number } | { to: "failed" };

/** What happens to a step after an error. */
export function decide(error: unknown, attempts: number, firstPause?: number): Decision {
  // Every other step would fail in the same way, so it waits without using up its attempts.
  if (error instanceof ChromeError || error instanceof UnavailableError || (error instanceof AiError && error.affectsAll)) return { to: "waiting", seconds: WAIT_SECONDS };
  if (error instanceof UserFacingError && error.status === SETUP_MISSING) return { to: "waiting", seconds: WAIT_SECONDS };
  if (error instanceof UserFacingError) return { to: "failed" }; // the reason is known, and stays the same. An AI reply was already asked for twice.
  if (error instanceof Error && /No application form was found/.test(error.message)) return { to: "failed" };
  return attempts >= MOST_ATTEMPTS ? { to: "failed" } : { to: "retrying", seconds: pauseSeconds(attempts, firstPause) };
}
