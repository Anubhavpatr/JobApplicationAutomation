import { z } from "zod";

export const PROVIDER_IDS = ["claude", "gemini", "groq", "custom"] as const;
export const ProviderIdSchema = z.enum(PROVIDER_IDS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

const wholeNumber = (min: number, max: number) => {
  const message = `Enter a whole number from ${min} to ${max}`;
  return z.number(message).int(message).min(min, message).max(max, message);
};

export const SettingsSchema = z.object({
  provider: ProviderIdSchema.default("claude"),
  /** The chosen model for each provider, so switching back and forth keeps the choice. */
  models: z.partialRecord(ProviderIdSchema, z.string()).default({ claude: "claude-opus-5-6" }),
  customBaseUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "Enter an address starting with http:// or https://" })]).default(""),
  workers: wholeNumber(1, 12).default(4),
  perCompanyLimit: wholeNumber(1, 50).default(3),
  similarityThreshold: z.number("Enter a number from 0.7 to 1").min(0.7, "Enter a number from 0.7 to 1").max(1, "Enter a number from 0.7 to 1").default(0.86),
  syncIntervalHours: wholeNumber(1, 168).default(6),
  tailorResume: z.boolean().default(true),
  reuseAiAnswers: z.boolean().default(true),
});
export type Settings = z.infer<typeof SettingsSchema>;

/** Where a provider's key comes from. The key itself is never sent to a client. */
export const KeySourceSchema = z.enum(["dashboard", "environment", "none"]);
export type KeySource = z.infer<typeof KeySourceSchema>;

export const SettingsViewSchema = z.object({ settings: SettingsSchema, keys: z.record(ProviderIdSchema, KeySourceSchema) });
export type SettingsView = z.infer<typeof SettingsViewSchema>;
export const KeyInputSchema = z.object({ key: z.string().trim().min(1, "Enter a key").max(500, "This key is too long") });
export const ModelListSchema = z.object({ models: z.array(z.string()) });
