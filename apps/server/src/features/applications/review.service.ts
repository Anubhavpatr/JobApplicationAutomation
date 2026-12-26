import { takesLetter, type AnswerEdit, type ApplicationDetail, type LetterEdit, type OutcomeInput } from "@jobpilot/contracts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { fitToField } from "../questions/questions.rules.ts";
import { startPreparing } from "./preparing.service.ts";
import * as repository from "./applications.repository.ts";
import { getApplication } from "./applications.service.ts";

const changed = (userId: number) => publish({ type: "changed", what: "applications" }, userId);

/** Reads what the user is deciding about, and refuses if it is no longer what they saw. */
async function readReviewed(userId: number, id: number, updatedAt: string): Promise<ApplicationDetail> {
  const application = await getApplication(userId, id);
  if (application.state !== "ready" || application.updatedAt !== updatedAt) throw outdated();
  return application;
}
const outdated = () => new UserFacingError("This application has changed since you opened it. Look at it again.", 409);

/** Allows exactly the reviewed version to be sent. */
export async function approve(userId: number, id: number, updatedAt: string) {
  const { letterProblems, sendLetter, fields } = await readReviewed(userId, id, updatedAt);
  if (letterProblems.length && sendLetter && fields.some(takesLetter)) throw new UserFacingError("Correct the cover letter first, or choose not to send it.", 409);
  if (!(await repository.approve(userId, id, updatedAt))) throw outdated();
  changed(userId);
}

/** Changes one answer for this application only. The form is then filled in again and returns to review. */
export async function editAnswer(userId: number, id: number, { key, values, updatedAt }: AnswerEdit) {
  const { fields, answers } = await readReviewed(userId, id, updatedAt);
  const field = fields.find((item) => item.key === key);
  if (!field || !answers.some((answer) => answer.key === key)) throw new UserFacingError("The form does not have this question.", 404);
  const fitted = values.length ? fitToField(values, field) : [];
  if (!fitted) throw new UserFacingError(field.options.length ? "Choose from the options that the form offers." : `The form allows at most ${field.maxLength} characters.`);
  if (field.required && !fitted.length) throw new UserFacingError("The form requires an answer to this question.");
  const edited = answers.map((answer) => (answer.key === key ? { key, values: fitted, source: fitted.length ? "user" as const : "blank" as const } : answer));
  await inTransaction(async () => {
    if (!(await repository.prepareAgain(userId, id, updatedAt, { answers: edited }, `You changed the answer to "${field.label}"`))) throw outdated();
    await startPreparing(userId, [id], "fill_form");
  });
  changed(userId);
}

export async function editLetter(userId: number, id: number, { text, send, updatedAt }: LetterEdit) {
  const { fields, coverLetter } = await readReviewed(userId, id, updatedAt);
  if (!send && fields.some((field) => field.required && takesLetter(field))) throw new UserFacingError("This form requires a cover letter.");
  const message = !send ? "You chose not to send the cover letter" : text !== coverLetter ? "You changed the cover letter" : "You chose to send the cover letter";
  await inTransaction(async () => {
    if (!(await repository.prepareAgain(userId, id, updatedAt, { letter: { text, send, changed: text !== coverLetter } }, message))) throw outdated();
    await startPreparing(userId, [id], "print_documents"); // the letter can also be an answer, so the answers follow
  });
  changed(userId);
}

/** The user says what happened, after finishing by hand or checking an unclear result. */
export async function setOutcome(userId: number, id: number, { submitted, confirmedBySite }: OutcomeInput) {
  const { state } = await getApplication(userId, id);
  const allowed = state === "check_result" || (state === "needs_you" && submitted);
  const moved = allowed && (submitted ? await repository.moveTo(id, "submitted", confirmedBySite ? "You sent it, and the site confirmed it" : "You marked it as submitted")
    : await repository.moveTo(id, "needs_you", "You marked it as not submitted", "It was not submitted. You can send it yourself on the company's page."));
  if (!moved) throw new UserFacingError("This application is not waiting for its result.", 409);
  changed(userId);
}
