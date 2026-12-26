import { z } from "zod";
import { ProviderIdSchema } from "../settings/settings.ts";

/** Providers whose address is fixed, so the admin can share a key for them. */
export const SHARED_PROVIDER_IDS = ["claude", "gemini", "groq"] as const;
export const SharedProviderIdSchema = z.enum(SHARED_PROVIDER_IDS);
export type SharedProviderId = z.infer<typeof SharedProviderIdSchema>;

/** `limited`: it works, but refuses requests for now, such as after a rate limit or used-up credit. */
export const ProviderStateSchema = z.enum(["working", "limited", "failing", "no key"]);
export type ProviderState = z.infer<typeof ProviderStateSchema>;
const Condition = z.object({ state: ProviderStateSchema, reason: z.string().nullable(), checkedAt: z.string().nullable() });

export const ProviderChoiceSchema = z.object({
  provider: z.union([z.literal("automatic"), ProviderIdSchema]),
  model: z.string().trim().min(1, "Choose a model").max(200).optional(),
});
export type ProviderChoice = z.infer<typeof ProviderChoiceSchema>;

export const ProvidersViewSchema = z.object({
  choice: ProviderChoiceSchema,
  /** What the next request would use. `switched` if that is not the first choice. */
  now: z.object({ provider: ProviderIdSchema, model: z.string(), ownKey: z.boolean(), switched: z.boolean() }).nullable(),
  providers: z.array(Condition.extend({ id: ProviderIdSchema, ownKey: z.boolean(), off: z.boolean(), models: z.array(z.string()) })),
});
export type ProvidersView = z.infer<typeof ProvidersViewSchema>;

const price = z.number("Enter a price").min(0, "Enter a price").max(1000, "This price is too high");
/** Prices are in US dollars per million tokens, as the providers publish them. */
export const ModelEntrySchema = z.object({
  provider: SharedProviderIdSchema, model: z.string().trim().min(1, "Enter the model's name").max(200),
  inputPrice: price, cachedPrice: price, outputPrice: price,
});
export type ModelEntry = z.infer<typeof ModelEntrySchema>;
/** The most capable model first. */
export const ModelOrderSchema = z.object({
  models: z.array(ModelEntrySchema).max(50).refine((models) => new Set(models.map(({ provider, model }) => `${provider} ${model}`)).size === models.length, "The same model is listed twice"),
});

export const AdminProvidersSchema = z.object({
  providers: z.array(Condition.extend({ id: SharedProviderIdSchema, key: z.enum(["saved", ".env", "none"]), offered: z.array(z.string()) })),
  models: z.array(ModelEntrySchema),
});
export type AdminProviders = z.infer<typeof AdminProvidersSchema>;
