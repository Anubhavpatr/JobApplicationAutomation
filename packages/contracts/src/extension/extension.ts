import { z } from "zod";
import { ApplicationSchema } from "../applications/applications.ts";

/** Chrome derives this from the public key in the extension's manifest, so it is the same on every computer. */
export const EXTENSION_ID = "gnpgbccmgmokkpeambcghibkdaefdoni";

export const PageQuerySchema = z.object({ url: z.url({ protocol: /^https?$/ }).max(4000) });

/** The application that belongs to the page in the user's Chrome, if there is one. */
export const PageMatchSchema = z.object({ application: ApplicationSchema.pick({ id: true, title: true, company: true, state: true }).nullable() });
export type PageMatch = z.infer<typeof PageMatchSchema>;

/** The dashboard shows this code, and the user types it into the extension. It works once, for a few minutes. */
export const ExtensionCodeSchema = z.object({ code: z.string(), expiresAt: z.string() });
export type ExtensionCode = z.infer<typeof ExtensionCodeSchema>;
export const ConnectSchema = z.object({ code: z.string().trim().min(1, "Enter the code from Settings in the dashboard").max(20) });
export const ConnectedSchema = z.object({ token: z.string(), name: z.string() });
export const ConnectionListSchema = z.object({ connections: z.array(z.object({ id: z.number(), connectedAt: z.string(), usedAt: z.string() })) });
export type ConnectionList = z.infer<typeof ConnectionListSchema>;

const FormFileSchema = z.object({ name: z.string(), type: z.string(), base64: z.string() });

/** Everything the user approved for one form, ready to be filled in. */
export const PreparedFormSchema = z.object({
  answers: z.array(z.object({ key: z.string(), values: z.array(z.string()) })),
  resume: FormFileSchema,
  /** Null if the user chose not to send it. */
  letter: FormFileSchema.nullable(),
});
export type PreparedForm = z.infer<typeof PreparedFormSchema>;
