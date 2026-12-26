import type { Account, AuthenticatorSetup, Me, NewAccount, Role, TemporaryPassword } from "@jobpilot/contracts";
import { decrypt, encrypt } from "../../config/encryption.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { isLastAdmin, nextStep, passwordChange } from "./accounts.rules.ts";
import * as repository from "./accounts.repository.ts";
import { checkCode, newSecret, setupAddress } from "./authenticator.ts";
import { hashPassword, isPassword, passwordProblem, temporaryPassword } from "./passwords.ts";
import { endSession, endSessions, findSession, startSession } from "./sessions.service.ts";

const TEMPORARY_HOURS = 24;

/** The signed-in account behind a request. The role is read again for each request, never taken from the browser. */
export interface SignedIn { id: number; role: Role; sessionId: number; kind: "dashboard" | "extension"; next: Me["next"] }

export async function findSignedIn(token: string): Promise<SignedIn | undefined> {
  const session = await findSession(token);
  const account = session && (await repository.readAccount(session.accountId));
  if (!session || account?.state !== "active") return undefined;
  return { id: account.id, role: account.role, sessionId: session.id, kind: session.kind, next: nextStep(account, session) };
}

/** Whatever is wrong, the answer is the same, so nobody can learn which accounts exist. */
export async function signIn(name: string, password: string): Promise<{ token: string; id: number }> {
  const account = await repository.findAccount(name);
  const right = await isPassword(account?.passwordHash, password);
  if (!account || !right || account.state !== "active") {
    await recordActivity("sign-in refused", { about: account?.id });
    throw new UserFacingError("The email address or password is wrong.", 401);
  }
  if (account.temporaryPasswordExpired) throw new UserFacingError("This temporary password has expired. Ask your admin for a new one.", 401);
  if (account.hasAuthenticator) return { id: account.id, token: await startSession(account.id, "dashboard", true) };
  await noteSignIn(account.id);
  return { id: account.id, token: await startSession(account.id) };
}

/** The second step. Replaces the half-finished session with a full one. */
export async function confirmSignIn({ id, sessionId }: SignedIn, code: string): Promise<string> {
  const secrets = await repository.readSecrets(id);
  const step = secrets?.authenticatorSecret && (await checkCode(decrypt(secrets.authenticatorSecret), code, secrets.authenticatorLastStep));
  if (!step || !(await repository.useStep(id, step))) {
    await recordActivity("sign-in refused", { about: id, detail: "wrong authenticator code" });
    throw new UserFacingError("This code is wrong or was already used. Enter the newest one.", 401);
  }
  await endSession(sessionId);
  await noteSignIn(id);
  return startSession(id);
}

async function noteSignIn(id: number) {
  await repository.writeSignedIn(id);
  await recordActivity("signed in", { by: id });
}

export async function signOut({ id, sessionId }: SignedIn) {
  await endSession(sessionId);
  await recordActivity("signed out", { by: id });
}

export async function signOutEverywhere({ id }: SignedIn) {
  await endSessions(id);
  await recordActivity("signed out everywhere", { by: id });
}

export async function getMe({ id, next }: SignedIn): Promise<Me> {
  const { role, name, email, checksEmail, hasAuthenticator } = await read(id);
  return { id, role, name, email, checksEmail, hasAuthenticator, next };
}

export const getAccountName = async (id: number) => (await read(id)).name;

/** For sensitive actions: the person at the screen must know the password. */
export async function confirmPassword(id: number, password: string) {
  if (await isPassword((await repository.readSecrets(id))?.passwordHash, password)) return;
  await recordActivity("password check refused", { by: id });
  throw new UserFacingError("This password is wrong.", 403);
}

/** Ends all other sessions, because someone else may know the old password. */
export async function changePassword({ id, sessionId }: SignedIn, current: string, password: string) {
  const account = await read(id);
  const way = passwordChange(account);
  if (way === "by link") throw new UserFacingError("This account changes its password only through a link sent by email.", 403);
  if (way === "on screen with the current one") await confirmPassword(id, current);
  await setPassword(account, password);
  await endSessions(id, { except: sessionId });
}

async function setPassword({ id, name, email, username }: repository.StoredAccount, password: string) {
  const problem = passwordProblem(password, [...name.split(/\s+/), username, email?.split("@")[0] ?? null]);
  if (problem) throw new UserFacingError(problem);
  if (await isPassword((await repository.readSecrets(id))?.passwordHash, password)) throw new UserFacingError("Choose a password that is different from the current one.");
  await repository.writePassword(id, await hashPassword(password));
  await recordActivity("password changed", { by: id });
}

export async function changeOwnEmail({ id }: SignedIn, email: string, password: string) {
  await confirmPassword(id, password);
  if (!(await repository.writeDetails(id, (await read(id)).name, email))) throw taken();
  await recordActivity("email address changed", { by: id });
  publish({ type: "changed", what: "account" }, id);
}

export async function startAuthenticator({ id }: SignedIn): Promise<AuthenticatorSetup> {
  const { name, email, username } = await read(id);
  const secret = newSecret();
  await repository.writeNewSecret(id, encrypt(secret));
  return { secret, address: setupAddress(secret, email ?? username ?? name) };
}

export async function finishAuthenticator({ id, sessionId }: SignedIn, code: string) {
  const { newAuthenticatorSecret } = (await repository.readSecrets(id)) ?? {};
  if (!newAuthenticatorSecret) throw new UserFacingError("Scan the picture first.", 409);
  const step = await checkCode(decrypt(newAuthenticatorSecret), code, 0);
  if (!step) throw new UserFacingError("This code is wrong. Check that the time on your phone is right, and enter the newest code.");
  await repository.acceptNewSecret(id, step);
  await endSessions(id, { except: sessionId });
  await recordActivity("authenticator turned on", { by: id });
}

/** Users whose background work goes on. */
export const listWorkingUsers = () => repository.listWorkingUsers();

// What admins do. `by` is the admin.

export async function listAccounts(): Promise<Account[]> {
  return (await repository.listAccounts()).map(({ createdAt, signedInAt, temporaryPasswordExpired: _, authenticatorRequired: __, ...account }) =>
    ({ ...account, createdAt: createdAt.toISOString(), signedInAt: signedInAt?.toISOString() ?? null }));
}

/** Later admins always need an authenticator code, which they set up when they first sign in. */
export async function createAccount(by: number, { role, name, email }: NewAccount): Promise<TemporaryPassword> {
  const password = temporaryPassword();
  const id = await repository.addAccount({ role, name, email, passwordHash: await hashPassword(password), temporaryHours: TEMPORARY_HOURS, authenticatorRequired: role === "admin" });
  if (!id) throw taken();
  await recordActivity("account created", { by, about: id, detail: role });
  return { account: await show(id), password };
}

/** Also how the admin hands over the data from before there were accounts: that account gets a person's name and address. */
export async function changeAccount(by: number, id: number, name: string, email: string) {
  await read(id);
  if (!(await repository.writeDetails(id, name, email))) throw taken();
  await recordActivity("account changed", { by, about: id });
  publish({ type: "changed", what: "account" }, id);
}

/** Disabling ends all sessions. Background work of a disabled account is left out where work is chosen. */
export async function setEnabled(by: number, id: number, enabled: boolean) {
  await inTransaction(async () => {
    const otherAdmins = await repository.countOtherWorkingAdmins(id);
    const account = await read(id);
    if (!enabled && isLastAdmin(account, otherAdmins)) throw new UserFacingError("This is the last admin account that works, so it cannot be disabled.", 409);
    await repository.writeState(id, enabled ? "active" : "disabled");
    await recordActivity(enabled ? "account enabled" : "account disabled", { by, about: id });
  });
  if (!enabled) await endSessions(id);
  publish({ type: "changed", what: "applications" }, id);
}

/** For a forgotten password or a lost phone. */
export async function resetAccess(by: number, id: number): Promise<TemporaryPassword> {
  await read(id);
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await inTransaction(async () => {
    await repository.writePassword(id, passwordHash, TEMPORARY_HOURS);
    await repository.removeAuthenticator(id);
    await recordActivity("access reset", { by, about: id });
  });
  await endSessions(id);
  return { account: await show(id), password };
}

export async function endAllSessions(by: number, id: number) {
  await read(id);
  await endSessions(id);
  await recordActivity("sessions ended", { by, about: id });
}

async function show(id: number): Promise<Account> {
  return (await listAccounts()).find((account) => account.id === id)!;
}

async function read(id: number): Promise<repository.StoredAccount> {
  const account = await repository.readAccount(id);
  if (!account) throw new UserFacingError("This account no longer exists.", 404);
  return account;
}

const taken = () => new UserFacingError("Another account already uses this email address.", 409);
