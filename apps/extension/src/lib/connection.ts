import { z } from "zod";

/** The extension's own access to one account, received for a code from the dashboard. */
const ConnectionSchema = z.object({ token: z.string(), name: z.string() });
export type Connection = z.infer<typeof ConnectionSchema>;
const NAME = "connection";

/** Pages, and the part of the extension that runs in them, must not be able to read the token. */
export const protectConnection = () => chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

export async function readConnection(): Promise<Connection | undefined> {
  return ConnectionSchema.safeParse((await chrome.storage.local.get(NAME))[NAME]).data;
}
export const saveConnection = (connection: Connection) => chrome.storage.local.set({ [NAME]: connection });
export const forgetConnection = () => chrome.storage.local.remove(NAME);
