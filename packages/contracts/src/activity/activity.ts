import { z } from "zod";

/** Everything the activity record can hold. */
export const ACTIVITY_KINDS = [
  "signed in", "sign-in refused", "password check refused", "signed out", "signed out everywhere", "access refused",
  "password changed", "email address changed", "authenticator turned on",
  "extension connected", "extension disconnected", "own key saved", "own key removed",
  "account created", "account changed", "account enabled", "account disabled", "access reset", "sessions ended", "system settings changed",
] as const;
export const ActivityKindSchema = z.enum(ACTIVITY_KINDS);
export type ActivityKind = z.infer<typeof ActivityKindSchema>;
