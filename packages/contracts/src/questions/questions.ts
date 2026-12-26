import { z } from "zod";
import { FIELD_KINDS } from "../forms/forms.ts";

export const QuestionSchema = z.object({
  id: z.number(), text: z.string(), help: z.string(), kind: z.enum(FIELD_KINDS), options: z.array(z.string()), multiple: z.boolean(),
  /** Where the answer applies, such as "Everywhere", "Australia" or a company. */
  appliesTo: z.string(),
  suggestion: z.string(), answer: z.array(z.string()).nullable(), waiting: z.number(),
  /** Some questions only the user may answer, so the AI is never asked about them. */
  helpAllowed: z.boolean(),
});
export type Question = z.infer<typeof QuestionSchema>;
export const QuestionListSchema = z.object({ open: z.array(QuestionSchema), saved: z.array(QuestionSchema) });
export type QuestionList = z.infer<typeof QuestionListSchema>;
export const AnswerInputSchema = z.object({ values: z.array(z.string().trim().min(1, "Enter an answer").max(5000)).min(1, "Choose or enter an answer").max(300) });
