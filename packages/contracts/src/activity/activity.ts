import { z } from "zod";

/** Everything the activity record can hold. */
export const ACTIVITY_KINDS = [
  "signed in", "sign-in refused", "password check refused", "signed out", "signed out everywhere", "access refused",
  "password changed", "email address changed", "authenticator turned on",
  "extension connected", "extension disconnected", "own key saved", "own key removed",
  "account created", "account changed", "account enabled", "account disabled", "access reset", "account deleted", "email check changed", "sessions ended", "system settings changed", "email settings changed", "step started again",
  "shared key saved", "shared key removed", "models changed", "plan changed", "plan given", "plan taken away",
  "subscription started", "subscription changed", "subscription cancelled", "subscription continued", "subscription ended",
] as const;
export const ActivityKindSchema = z.enum(ACTIVITY_KINDS);
export type ActivityKind = z.infer<typeof ActivityKindSchema>;

/** `account` did it, and it concerns `about`. Null if unknown or deleted since. */
export const ActivitySchema = z.object({ id: z.number(), at: z.string(), kind: ActivityKindSchema, account: z.string().nullable(), about: z.string().nullable(), detail: z.string() });
export type Activity = z.infer<typeof ActivitySchema>;
export const ActivityListSchema = z.object({ total: z.number(), pageSize: z.number(), activity: z.array(ActivitySchema) });
export const ActivityQuerySchema = z.object({ page: z.coerce.number().int().min(1).default(1), kind: ActivityKindSchema.optional() });
