import { createHash, randomBytes } from "node:crypto";
import { announceSessionEnd } from "../../live-updates/live-updates.ts";
import * as repository from "./sessions.repository.ts";

export const IDLE_DAYS = 14;
const LONGEST_DAYS = 90;
const CODE_MINUTES = 10;

/** Tokens, links and codes made here are long and random, so a fast hash is enough to keep a copy of the database useless. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export async function startSession(accountId: number, kind: repository.SessionKind = "dashboard", needsCode = false): Promise<string> {
  const token = newToken();
  await repository.addSession(accountId, hashToken(token), kind, needsCode);
  return token;
}

export async function findSession(token: string): Promise<repository.Session | undefined> {
  const session = await repository.findSession(hashToken(token), IDLE_DAYS, LONGEST_DAYS, CODE_MINUTES);
  if (session) await repository.markUsed(session.id);
  return session;
}

export async function endSession(id: number) {
  await repository.deleteSession(id);
  await announceSessionEnd([id]);
}

/** Also closes their live updates. */
export async function endSessions(accountId: number, options: Parameters<typeof repository.deleteSessions>[1] = {}) {
  await announceSessionEnd(await repository.deleteSessions(accountId, options));
}

export const listConnections = (accountId: number) => repository.listSessions(accountId, "extension");
export async function endConnection(accountId: number, id: number): Promise<boolean> {
  const ended = await repository.deleteOwnSession(accountId, id, "extension");
  if (ended) await announceSessionEnd([id]);
  return ended;
}

export const forgetOldSessions = () => repository.deleteOldSessions(IDLE_DAYS, LONGEST_DAYS);
