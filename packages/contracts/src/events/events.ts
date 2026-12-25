import { z } from "zod";

/** Sent over the WebSocket. Carries no secrets or resume content: clients reload what changed. */
export const LiveEventSchema = z.object({ type: z.literal("changed"), what: z.enum(["settings", "profile", "search", "sources", "jobs", "applications", "questions"]) });
export type LiveEvent = z.infer<typeof LiveEventSchema>;
