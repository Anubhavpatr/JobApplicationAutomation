import { createApi } from "@jobpilot/ui";
import { forgetConnection, readConnection } from "./connection.ts";

declare const __BACKEND__: string;

/** The address is fixed when the extension is built. It never talks to anything else. */
export const BACKEND = __BACKEND__;
export const api = createApi(BACKEND, { readToken: async () => (await readConnection())?.token, onSignedOut: () => void forgetConnection() });
