/**
 * Reads and fills job application forms. It runs inside the page, both for the backend's workers and for the
 * browser extension, so a form behaves the same in both. It never presses Submit.
 */
export { readForm } from "./scan/read-form.ts";
export { fillForm } from "./fill/fill-form.ts";
export { fillPrepared, type FilledPreparedForm } from "./prepared/fill-prepared.ts";
export { findSubmitButton, findSubmitProblems } from "./outcome/submit-button.ts";
export { rememberForm } from "./outcome/pressed-form.ts";
export { isConfirmationPage, readOutcome } from "./outcome/read-outcome.ts";
