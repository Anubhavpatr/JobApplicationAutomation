import type { StepKind } from "@jobpilot/contracts";
import type { ClaimedStep } from "../features/steps/steps.service.ts";
import { chooseAnswersStep } from "./steps/choose-answers.ts";
import { deleteAccountDataStep } from "./steps/delete-account-data.ts";
import { fillFormStep } from "./steps/fill-form.ts";
import { printDocumentsStep } from "./steps/print-documents.ts";
import { readFormStep } from "./steps/read-form.ts";
import { readResumeStep } from "./steps/read-resume.ts";
import { sendEmailStep } from "./steps/send-email.ts";
import { suggestAnswersStep } from "./steps/suggest-answers.ts";
import { suggestTitlesStep } from "./steps/suggest-titles.ts";
import { syncSubscriptionStep } from "./steps/sync-subscription.ts";
import { writeDocumentsStep } from "./steps/write-documents.ts";

/**
 * Does the slow part of a step, with no transaction open. `save` runs afterwards in the transaction that ends the step, so its
 * changes and the next step are saved together, or not at all. `result` is for a user who follows the step on screen.
 */
export type StepHandler = (step: ClaimedStep) => Promise<{ result?: unknown; save?: () => Promise<void> } | void>;

export const HANDLERS: Record<StepKind, StepHandler> = {
  read_form: readFormStep,
  write_documents: writeDocumentsStep,
  print_documents: printDocumentsStep,
  choose_answers: chooseAnswersStep,
  fill_form: fillFormStep,
  read_resume: readResumeStep,
  suggest_titles: suggestTitlesStep,
  suggest_answers: suggestAnswersStep,
  send_email: sendEmailStep,
  delete_account_data: deleteAccountDataStep,
  sync_subscription: syncSubscriptionStep,
};
