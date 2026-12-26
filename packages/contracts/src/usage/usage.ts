import { z } from "zod";

/** Counts only, never what was asked or answered. The cost is in US dollars. */
const Counts = { requests: z.number(), failed: z.number(), reused: z.number(), switched: z.number(), ownKey: z.number(), cost: z.number() };
export const UsageSchema = z.object({
  days: z.number(),
  users: z.array(z.object({ id: z.number(), name: z.string(), applications: z.number(), submitted: z.number(), ...Counts })),
  models: z.array(z.object({ provider: z.string(), model: z.string(), requests: z.number(), failed: z.number(), cost: z.number() })),
});
export type Usage = z.infer<typeof UsageSchema>;
export const UsageQuerySchema = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });
