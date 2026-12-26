import { EXTENSION_ID } from "@jobpilot/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import { environment } from "../config/environment.ts";
import { IDLE_DAYS } from "../features/accounts/sessions.service.ts";

const NAME = "jobpilot_session";
/** Scripts on the page cannot read it, and other websites cannot make the browser send it. */
const options = { path: "/", httpOnly: true, sameSite: "strict", secure: environment.publicUrl.startsWith("https:") } as const;

export const setSessionCookie = (reply: FastifyReply, token: string) => reply.setCookie(NAME, token, { ...options, maxAge: IDLE_DAYS * 24 * 60 * 60 });
export const clearSessionCookie = (reply: FastifyReply) => reply.clearCookie(NAME, options);

/** Browsers cannot add a header when opening a WebSocket, but they can name protocols. */
export const TOKEN_PROTOCOL = "jobpilot-token.";

/** The dashboard uses a cookie. The extension sends its own token, and never counts as whoever uses the dashboard in the same browser. */
export function readToken({ headers, cookies }: FastifyRequest): string | undefined {
  if (headers.authorization?.startsWith("Bearer ")) return headers.authorization.slice("Bearer ".length);
  const named = headers["sec-websocket-protocol"]?.split(",").map((name) => name.trim()).find((name) => name.startsWith(TOKEN_PROTOCOL));
  if (named) return named.slice(TOKEN_PROTOCOL.length);
  return headers.origin === `chrome-extension://${EXTENSION_ID}` ? undefined : cookies[NAME];
}
