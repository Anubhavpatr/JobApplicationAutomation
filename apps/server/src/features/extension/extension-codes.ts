import { randomInt } from "node:crypto";
import type { ExtensionCode } from "@jobpilot/contracts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { getAccountName } from "../accounts/accounts.service.ts";
import { endConnection, hashToken, startSession } from "../accounts/sessions.service.ts";
import { countAttempt } from "../accounts/sign-in-attempts.ts";
import { recordActivity } from "../activity/activity.service.ts";
import * as repository from "./extension-codes.repository.ts";

const VALID_MINUTES = 10;
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // without 0, O, 1, I and L
const LENGTH = 8;

const normal = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A short code to type into the extension (EXT-6). A new one replaces the earlier one. */
export async function createCode(userId: number): Promise<ExtensionCode> {
  const code = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const expiresAt = await repository.writeCode(userId, hashToken(code), VALID_MINUTES);
  return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt: expiresAt.toISOString() };
}

/** Exchanges the code for a token of the extension's own. A code works once. */
export async function connectWithCode(code: string, address: string): Promise<{ token: string; name: string }> {
  const attempt = await countAttempt("extension code", "", address);
  const userId = await repository.takeCode(hashToken(normal(code)));
  if (!userId) {
    await attempt.failed({ detail: "extension code" });
    throw new UserFacingError("This code is wrong or has expired. Get a new one in Settings.", 401);
  }
  await attempt.succeeded();
  const token = await startSession(userId, "extension");
  await recordActivity("extension connected", { by: userId });
  publish({ type: "changed", what: "account" }, userId); // the dashboard shows the new connection
  return { token, name: await getAccountName(userId) };
}

export { listConnections } from "../accounts/sessions.service.ts";

export async function disconnect(userId: number, id: number): Promise<boolean> {
  const ended = await endConnection(userId, id);
  if (ended) await recordActivity("extension disconnected", { by: userId });
  return ended;
}
