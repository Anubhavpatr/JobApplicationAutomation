import { z } from "zod";
import { ProviderChoiceSchema } from "../providers/providers.ts";

/** What the buttons ask for. */
export const HELP_CHANGES = ["shorter", "longer", "simpler", "more formal", "different"] as const;
export const HelpChangeSchema = z.enum(HELP_CHANGES);
export type HelpChange = z.infer<typeof HelpChangeSchema>;

/** In plain words, or an exact provider and model. */
export const HelpModelSchema = z.union([z.enum(["best", "fastest"]), ProviderChoiceSchema]);
export type HelpModel = z.infer<typeof HelpModelSchema>;

export const HelpRequestSchema = z.object({
  model: HelpModelSchema.default("best"),
  change: HelpChangeSchema.optional(),
  /** The user's own words. A fact they give here counts as true, like their resume. */
  wish: z.string().trim().max(1000, "This is too long").default(""),
  /** The version to change. */
  from: z.number().int().positive().optional(),
  /** What the user has typed so far. */
  typed: z.string().max(5000).default(""),
});
export type HelpRequest = z.infer<typeof HelpRequestSchema>;
/** During review: for one field of the form. */
export const FieldHelpRequestSchema = HelpRequestSchema.extend({ key: z.string().min(1).max(2000) });

export const AnswerVersionSchema = z.object({
  id: z.number(), values: z.array(z.string()),
  /** The words of the resume it relies on. Empty if there are none. */
  evidence: z.string(),
  /** A fact that is needed and that the resume does not state. */
  missing: z.string(),
  /** What it claims without support. */
  problems: z.array(z.string()),
  provider: z.string(), model: z.string(), switched: z.boolean(),
  change: HelpChangeSchema.nullable(), wish: z.string(), at: z.string(),
});
export type AnswerVersion = z.infer<typeof AnswerVersionSchema>;
/** The newest first. They are removed when the question is answered, and after a day at most. */
export const AnswerVersionsSchema = z.object({ versions: z.array(AnswerVersionSchema) });
export const HelpStartedSchema = z.object({ questions: z.number() });
