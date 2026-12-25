import { z } from "zod";

/** How often an earlier AI answer was used instead of sending a request, since the stored answers were last cleared. */
export const AiReuseSchema = z.object({ available: z.boolean(), reused: z.number(), sent: z.number() });
export type AiReuse = z.infer<typeof AiReuseSchema>;
