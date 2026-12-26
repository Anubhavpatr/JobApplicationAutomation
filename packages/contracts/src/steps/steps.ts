import { z } from "zod";

/** Slow work, each kind handled by one file in the backend's workers/steps. */
export const STEP_KINDS = ["read_form", "write_documents", "print_documents", "choose_answers", "fill_form", "read_resume", "suggest_titles", "suggest_answers", "send_email", "sync_subscription", "delete_account_data"] as const;
export const StepKindSchema = z.enum(STEP_KINDS);
export type StepKind = z.infer<typeof StepKindSchema>;

export const STEP_STATUSES = ["pending", "published", "processing", "retrying", "waiting", "done", "failed"] as const;
export const StepStatusSchema = z.enum(STEP_STATUSES);
export type StepStatus = z.infer<typeof StepStatusSchema>;

/** The reply to a request that starts slow work. The result is read from the step. */
export const StartedStepSchema = z.object({ step: z.number() });
export type StartedStep = z.infer<typeof StartedStepSchema>;

export const StepSchema = z.object({
  id: z.number(), kind: StepKindSchema, status: StepStatusSchema,
  /** Why it waits, is tried again or failed. */
  reason: z.string().nullable(),
  /** What it produced. Its shape depends on the kind. */
  result: z.unknown(),
});
export type Step = z.infer<typeof StepSchema>;

/** For the admin. Shows no content, only what kind of work failed. */
export const FailedStepSchema = z.object({
  id: z.number(), kind: StepKindSchema, account: z.string().nullable(), attempts: z.number(), error: z.string().nullable(), /** Only for emails, where it says what the mail server answered. */ reason: z.string().nullable(), trace: z.string(), failedAt: z.string(),
});
export type FailedStep = z.infer<typeof FailedStepSchema>;
export const FailedStepListSchema = z.object({ total: z.number(), steps: z.array(FailedStepSchema) });
export type FailedStepList = z.infer<typeof FailedStepListSchema>;
