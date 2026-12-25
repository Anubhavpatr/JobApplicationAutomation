import type { FillResult, FormField, PreparedForm } from "@jobpilot/contracts";

const FILES = ["resume", "cover_letter", "file"];

/** What the user still has to do, because JobPilot has no approved answer for it or the form did not keep one. */
export function findUnfinished(fields: FormField[], { answers, letter }: Pick<PreparedForm, "answers" | "letter">, results: Pick<FillResult, "key" | "ok">[]): string[] {
  const answered = new Set(answers.filter(({ values }) => values.length).map(({ key }) => key));
  const labels = new Map(fields.map(({ key, label }) => [key, label]));
  return [
    ...fields.filter(({ kind, required }) => required && (kind === "file" || (kind === "cover_letter" && !letter))).map(({ label }) => `"${label}" needs a file from you.`),
    ...fields.filter(({ key, kind, required }) => required && !FILES.includes(kind) && !answered.has(key)).map(({ label }) => `"${label}" is not answered.`),
    ...results.filter(({ ok }) => !ok).map(({ key }) => `"${labels.get(key) ?? key}" did not keep the approved answer.`),
  ];
}
