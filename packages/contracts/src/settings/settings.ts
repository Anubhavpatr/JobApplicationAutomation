import { z } from "zod";

export const PROVIDER_IDS = ["claude", "gemini", "groq", "custom"] as const;
export const ProviderIdSchema = z.enum(PROVIDER_IDS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

const wholeNumber = (min: number, max: number) => {
  const message = `Enter a whole number from ${min} to ${max}`;
  return z.number(message).int(message).min(min, message).max(max, message);
};

/** What each user chooses for themselves. */
export const SettingsSchema = z.object({
  /** `automatic` takes the most capable model that works. A provider chosen by hand is tried first. */
  provider: z.union([z.literal("automatic"), ProviderIdSchema]).default("automatic"),
  /** The chosen model for each provider, so switching back and forth keeps the choice. */
  models: z.partialRecord(ProviderIdSchema, z.string()).default({}),
  /** Whether other providers may answer when the chosen one fails. */
  mayFollow: z.boolean().default(true),
  /** Never receive anything from this user. */
  providersOff: z.array(ProviderIdSchema).max(PROVIDER_IDS.length).default([]),
  customBaseUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "Enter an address starting with http:// or https://" })]).default(""),
  perCompanyLimit: wholeNumber(1, 50).default(3),
  similarityThreshold: z.number("Enter a number from 0.7 to 1").min(0.7, "Enter a number from 0.7 to 1").max(1, "Enter a number from 0.7 to 1").default(0.86),
  tailorResume: z.boolean().default(true),
  reuseAiAnswers: z.boolean().default(true),
});
export type Settings = z.infer<typeof SettingsSchema>;

/** What the admin chooses for everyone. */
export const SystemSettingsSchema = z.object({
  /** Forms opened at the same time, to prepare or to submit. Each needs a page in Chrome. */
  workers: wholeNumber(1, 12).default(4),
  /** Large AI requests of bulk work sent at the same time, by all programs together. */
  aiSteps: wholeNumber(1, 50).default(4),
  syncIntervalHours: wholeNumber(1, 168).default(6),
  /** Whether a custom AI provider may be inside the server's own network, such as a model on this computer (SEC-6). */
  allowLocalAddresses: z.boolean().default(false),
  /** The free trial of each new account, in US dollars of AI cost. */
  trialDollars: z.number("Enter an amount").min(0, "Enter an amount").max(100, "The most is 100").default(0.5),
});
export type SystemSettings = z.infer<typeof SystemSettingsSchema>;

/** Whose key a provider is used with: the user's own, or the shared one of the admin. The key itself is never sent to a client. */
export const KeySourceSchema = z.enum(["own", "shared", "none"]);
export type KeySource = z.infer<typeof KeySourceSchema>;

export const SettingsViewSchema = z.object({ settings: SettingsSchema, keys: z.record(ProviderIdSchema, KeySourceSchema) });
export type SettingsView = z.infer<typeof SettingsViewSchema>;
export const KeyInputSchema = z.object({ key: z.string().trim().min(1, "Enter a key").max(500, "This key is too long") });
/** Adding a key asks for the password again, because it decides where the resume is sent. */
export const OwnKeyInputSchema = KeyInputSchema.extend({ password: z.string().min(1, "Enter your password").max(200) });
export const ModelListSchema = z.object({ models: z.array(z.string()) });
