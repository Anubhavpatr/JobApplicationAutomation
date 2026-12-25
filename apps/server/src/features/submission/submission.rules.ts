import type { Answer, FormField, PageOutcome } from "@jobpilot/contracts";
import { fitToField } from "../questions/questions.rules.ts";

const FILES = ["resume", "cover_letter", "file"];
const isFile = ({ kind }: FormField) => FILES.includes(kind);

/** How the form differs from the one the user approved, as far as that matters. If anything does, it goes back to review. */
export function findChanges(reviewed: FormField[], now: FormField[], answers: Answer[]): string[] {
  const before = new Map(reviewed.map((field) => [field.key, field]));
  const present = new Map(now.map((field) => [field.key, field]));
  const values = new Map(answers.map((answer) => [answer.key, answer.values]));
  const labelOf = (key: string) => before.get(key)?.label ?? key;
  return [
    ...now.filter(({ key, required }) => required && !before.has(key)).map(({ label }) => `The form has a new required question: "${label}".`),
    ...now.filter((field) => field.required && before.get(field.key)?.required === false && !isFile(field) && !values.get(field.key)?.length).map(({ label }) => `"${label}" is required now.`),
    ...[...values].filter(([, given]) => given.length).flatMap(([key, given]) => {
      const field = present.get(key);
      if (!field) return [`The form no longer asks "${labelOf(key)}".`];
      return fitToField(given, field) ? [] : [`The form no longer accepts the answer to "${field.label}".`];
    }),
  ];
}

/** Reasons to let the user finish the form, found before anything is sent. */
export function findBlockers(fields: FormField[], answers: Answer[], sendLetter: boolean, results: { key: string; ok: boolean }[]): string[] {
  const answered = new Set(answers.filter(({ values }) => values.length).map(({ key }) => key));
  const labels = new Map(fields.map(({ key, label }) => [key, label]));
  return [
    ...fields.filter(({ kind, required }) => required && (kind === "file" || (kind === "cover_letter" && !sendLetter))).map(({ label }) => `"${label}" needs a file from you.`),
    ...fields.filter((field) => field.required && !isFile(field) && !answered.has(field.key)).map(({ label }) => `"${label}" is not answered.`),
    ...results.filter(({ ok }) => !ok).map(({ key }) => `"${labels.get(key) ?? key}" did not keep the approved answer.`),
  ];
}

export type Sent = { state: "submitted" | "needs_you" | "check_result"; note: string | null };

/** How long an error has to stay on the page. Some appear for a moment while the application is still being sent. */
const SETTLED_MS = 2_500;

/**
 * Follows the page after Submit was pressed and decides once it is certain. Only clear proof counts as submitted, and
 * an error counts only if it is new and stays. Until then there is no decision.
 */
export function createOutcomeReader(before: PageOutcome) {
  let error: { detail: string; since: number } | undefined;
  return (outcome: PageOutcome | undefined, now: number): Sent | undefined => {
    if (outcome?.state !== "errors" || outcome.detail === before.detail) error = undefined;
    if (!outcome) return undefined; // the page is changing
    if (outcome.state === "confirmed") return { state: "submitted", note: null };
    if (outcome.state === "captcha" || outcome.state === "code") return { state: "needs_you", note: outcome.detail };
    if (outcome.state !== "errors" || outcome.detail === before.detail) return undefined;
    if (error?.detail !== outcome.detail) error = { detail: outcome.detail, since: now };
    return now - error.since >= SETTLED_MS ? { state: "needs_you", note: `The site did not accept the form: ${outcome.detail}` } : undefined;
  };
}
export const UNCLEAR: Sent = { state: "check_result", note: "Submit was pressed, but the site did not say whether it worked. Check your email or the company's site." };
