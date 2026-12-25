import { z } from "zod";

export const FIELD_KINDS = ["text", "textarea", "select", "combobox", "typeahead", "radio", "checkboxes", "checkbox", "buttons", "resume", "cover_letter", "file"] as const;

export const FormFieldSchema = z.object({
  /** Identifies the field each time the form is opened. Taken from the label, because ids change. */
  key: z.string(),
  label: z.string(),
  /** Further explanation shown beside the question. */
  help: z.string(),
  kind: z.enum(FIELD_KINDS),
  required: z.boolean(),
  /** The choices offered. Empty for free text, and for lists that only appear while typing. */
  options: z.array(z.string()),
  /** Whether several options may be chosen. */
  multiple: z.boolean(),
  /** The longest text accepted, if the form states one. */
  maxLength: z.number().optional(),
});
export type FormField = z.infer<typeof FormFieldSchema>;

/** A form takes the cover letter as text or as a file. */
export const takesLetterText = ({ kind, label }: Pick<FormField, "label" | "kind">) => kind === "textarea" && /cover(ing)? letter/i.test(label);
export const takesLetter = (field: Pick<FormField, "label" | "kind">) => field.kind === "cover_letter" || takesLetterText(field);
export type FieldKind = FormField["kind"];

/** What to put in one field: text, the chosen options, or a file. */
export interface FillInstruction { key: string; values?: string[]; file?: { name: string; type: string; base64: string } }

/** What the page really holds afterwards. */
export interface FillResult { key: string; ok: boolean; actual: string }

export interface FilledForm {
  results: FillResult[];
  /** The form as it is after filling. Some questions only appear once another is answered. */
  fields: FormField[];
}

export type PageState = "form" | "confirmed" | "captcha" | "code" | "errors";
export interface PageOutcome { state: PageState; detail: string }
