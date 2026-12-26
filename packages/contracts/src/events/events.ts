import { z } from "zod";

export const EVENT_NAMES = ["account", "settings", "profile", "search", "sources", "jobs", "applications", "questions", "steps", "providers", "plan"] as const;
/** Sent over the WebSocket. Carries no secrets or resume content: clients reload what changed. */
export const LiveEventSchema = z.object({ type: z.literal("changed"), what: z.enum(EVENT_NAMES) });
export type LiveEvent = z.infer<typeof LiveEventSchema>;

/** Why the backend closed a live connection for good. Trying again needs a new sign-in. */
export const SESSION_ENDED = 4401;
