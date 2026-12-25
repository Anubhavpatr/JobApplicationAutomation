import { PageMatchSchema, PreparedFormSchema } from "@jobpilot/contracts";
import { z } from "zod";

/** What a page may ask of the background part, and what it gets back. Which page is asking is known from Chrome, not from the message. */
const REPLIES = {
  /** Which application belongs to this page. */
  match: PageMatchSchema,
  /** The approved answers and files for this page. */
  form: PreparedFormSchema,
  /** The user pressed the site's Submit button. */
  pressed: z.null(),
  /** The site confirmed it. True if this belonged to an application whose Submit was pressed in this tab. */
  confirmed: z.boolean(),
  /** The user says that they submitted it. */
  submitted: z.null(),
};
export const RequestSchema = z.object({ type: z.enum(["match", "form", "pressed", "confirmed", "submitted"]) });
export type RequestType = z.infer<typeof RequestSchema>["type"];
export type Reply<Type extends RequestType> = z.infer<(typeof REPLIES)[Type]>;

const EnvelopeSchema = z.discriminatedUnion("ok", [z.object({ ok: z.literal(true), data: z.unknown() }), z.object({ ok: z.literal(false), error: z.string() })]);
export type Envelope = z.infer<typeof EnvelopeSchema>;

export async function ask<Type extends RequestType>(type: Type): Promise<Reply<Type>> {
  const envelope = EnvelopeSchema.parse(await chrome.runtime.sendMessage({ type }));
  if (!envelope.ok) throw new Error(envelope.error);
  return REPLIES[type].parse(envelope.data) as Reply<Type>;
}
