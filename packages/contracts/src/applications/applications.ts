import { z } from "zod";
import { FormFieldSchema } from "../forms/forms.ts";

export const APPLICATION_STATES = ["queued", "preparing", "needs_answers", "ready", "approved", "submitting", "needs_you", "check_result", "failed", "submitted", "skipped"] as const;
export const ApplicationStateSchema = z.enum(APPLICATION_STATES);
export type ApplicationState = z.infer<typeof ApplicationStateSchema>;

/** Where an answer came from. Shown during review, because some need a closer look than others. */
export const ANSWER_SOURCES = ["profile", "saved", "similar", "resume", "draft", "cover_letter", "user", "blank"] as const;
export const AnswerSchema = z.object({
  key: z.string(), values: z.array(z.string()), source: z.enum(ANSWER_SOURCES),
  /** The resume's own words, or the earlier question that was matched. */
  evidence: z.string().optional(),
  /** The saved answer it was taken from. */
  questionId: z.number().optional(),
});
export type Answer = z.infer<typeof AnswerSchema>;

export const ApplicationSchema = z.object({
  id: z.number(), state: ApplicationStateSchema, note: z.string().nullable(), company: z.string(), title: z.string(), location: z.string(),
  score: z.number().nullable(), openQuestions: z.number(), updatedAt: z.string(),
});
export type Application = z.infer<typeof ApplicationSchema>;

export const APPLICATIONS_PER_PAGE = 25;
export const ApplicationListSchema = z.object({ total: z.number(), applications: z.array(ApplicationSchema) });
export const ApplicationQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1), state: ApplicationStateSchema.optional() });
export type ApplicationQuery = z.infer<typeof ApplicationQuerySchema>;

export const ApplicationDetailSchema = ApplicationSchema.extend({
  url: z.string(), formUrl: z.string(), jobId: z.number(), missingSkills: z.array(z.string()),
  /** What the truth check changed in the resume. */
  resumeNotes: z.array(z.string()),
  coverLetter: z.string(), sendLetter: z.boolean(),
  /** Claims in the letter that the resume does not support. The user has to correct them. */
  letterProblems: z.array(z.string()),
  fields: z.array(FormFieldSchema), answers: z.array(AnswerSchema),
  /** Keys of the fields that only the user may answer, so the AI is not asked about them. */
  noHelpFor: z.array(z.string()),
  /** Fields the form did not accept or that JobPilot cannot fill. */
  formProblems: z.array(z.string()),
  /** Which AI model wrote what, and whether it stood in for another provider. */
  madeBy: z.array(z.object({ purpose: z.string(), provider: z.string(), model: z.string(), switched: z.boolean() })),
  /** Text from outside that looks like orders to an AI, such as "job advert". */
  suspicious: z.array(z.string()),
  hasDocuments: z.boolean(), hasScreenshot: z.boolean(),
  /** What it was made from. Stays the same when the user changes these later. */
  madeFrom: z.object({ resumeSavedAt: z.string().nullable(), titles: z.array(z.string()), places: z.array(z.string()) }),
  events: z.array(z.object({ at: z.string(), message: z.string() })),
});
export type ApplicationDetail = z.infer<typeof ApplicationDetailSchema>;

/** `updatedAt` says which version the user looked at. If it has changed since, nothing happens. */
const Reviewed = z.object({ updatedAt: z.string() });
export const ApproveInputSchema = Reviewed;
export const AnswerEditSchema = Reviewed.extend({ key: z.string(), values: z.array(z.string().trim().min(1).max(5000)).max(300) });
export type AnswerEdit = z.infer<typeof AnswerEditSchema>;
export const LetterEditSchema = Reviewed.extend({ text: z.string().trim().min(1, "Enter a letter, or choose not to send one").max(5000, "This letter is too long"), send: z.boolean() });
export type LetterEdit = z.infer<typeof LetterEditSchema>;
export const OutcomeInputSchema = z.object({ submitted: z.boolean(), /** The extension saw the site's confirmation, so nobody had to say it. */ confirmedBySite: z.boolean().default(false) });
export type OutcomeInput = z.infer<typeof OutcomeInputSchema>;

export const WorkSchema = z.object({
  counts: z.record(ApplicationStateSchema, z.number()), paused: z.boolean(),
  /** Why work is waiting although it is not paused, such as an AI rate limit. */
  waitingFor: z.string().nullable(),
});
export type Work = z.infer<typeof WorkSchema>;
export const PausedInputSchema = z.object({ paused: z.boolean() });

const count = z.number().int().min(1, "Enter a number from 1 to 1000").max(1000, "Enter a number from 1 to 1000");
const score = z.number().int().min(0, "Enter a score from 0 to 100").max(100, "Enter a score from 0 to 100");
export const QueueBestSchema = z.object({ best: count, minScore: score });
export type QueueBest = z.infer<typeof QueueBestSchema>;
export const QueueInputSchema = z.union([QueueBestSchema, z.object({ jobIds: z.array(z.number().int().positive()).min(1).max(1000) })]);
export type QueueInput = z.infer<typeof QueueInputSchema>;
export const QueueResultSchema = z.object({
  queued: z.number(),
  /** Jobs left out because the company already has as many applications as the limit allows. */
  overCompanyLimit: z.number(),
  /** Jobs that are closed or already have an application. */
  notAvailable: z.number(),
});
export type QueueResult = z.infer<typeof QueueResultSchema>;
