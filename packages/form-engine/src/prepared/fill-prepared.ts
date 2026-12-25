import type { FillInstruction, FillResult, FormField, PreparedForm } from "@jobpilot/contracts";
import { fillForm } from "../fill/fill-form.ts";
import { readForm } from "../scan/read-form.ts";
import { findUnfinished } from "./find-unfinished.ts";

/** Answering one question can reveal another. More rounds than this means the form does something unexpected. */
const MOST_ROUNDS = 4;

export interface FilledPreparedForm {
  /** The form as it is now, including questions that only appeared while filling. */
  fields: FormField[];
  /** What is left for the user, in plain words. Empty if everything is filled in as approved. */
  unfinished: string[];
}

/** Fills in the approved answers and attaches the approved files. Never decides an answer itself, and never submits. */
export async function fillPrepared(prepared: PreparedForm): Promise<FilledPreparedForm> {
  let fields = await readForm();
  const files = fields.flatMap(({ key, kind }): FillInstruction[] => {
    const file = kind === "resume" ? prepared.resume : kind === "cover_letter" ? prepared.letter : null;
    return file ? [{ key, file }] : [];
  });
  const isFile = (key: string) => files.some((file) => file.key === key);
  const values = (): FillInstruction[] => prepared.answers.flatMap(({ key, values }) => {
    const field = fields.find((item) => item.key === key);
    // The site may fill in a blank field from the resume, so a text left blank is emptied.
    return field && (values.length || ["text", "textarea"].includes(field.kind)) ? [{ key, values }] : [];
  });

  let filled = await fillForm([...files, ...values()]);
  const attached = filled.results.filter(({ key }) => isFile(key));
  for (let round = 1; round < MOST_ROUNDS; round++) {
    const known = new Set(fields.map(({ key }) => key));
    if (filled.fields.every(({ key }) => known.has(key))) break;
    const withFiles = fields.filter(({ key }) => isFile(key)); // an attached file can replace its field
    const read = await readForm(); // only this also finds the options of the new questions
    fields = [...read, ...withFiles.filter(({ key }) => !read.some((field) => field.key === key))];
    filled = await fillForm(values());
  }
  fields = fields.filter(({ key }) => isFile(key) || filled.fields.some((field) => field.key === key)); // some questions disappear again
  const results: FillResult[] = [...attached, ...filled.results.filter(({ key }) => !isFile(key))];
  return { fields, unfinished: findUnfinished(fields, prepared, results) };
}
