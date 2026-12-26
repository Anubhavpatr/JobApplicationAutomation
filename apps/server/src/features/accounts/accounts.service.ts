import type { AccessWay, Account, AuthenticatorSetup, GivenAccess, Me, NewAccount, Role } from "@jobpilot/contracts";
import { decrypt, encrypt } from "../../config/encryption.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { publish } from "../../live-updates/live-updates.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { canSendEmail, notify, queueEmail, requireEmail } from "../email/email.service.ts";
import { isLastAdmin, nextStep, passwordChange } from "./accounts.rules.ts";
import * as repository from "./accounts.repository.ts";
import { checkCode, newSecret, setupAddress } from "./authenticator.ts";
import { createLink, endLinks, findLink, INVITATION_HOURS, useLink } from "./one-time-links.ts";
import { hashPassword, isPassword, passwordProblem, temporaryPassword } from "./passwords.ts";
import { endSession, endSessions, findSession, startSession } from "./sessions.service.ts";
import { countAttempt, forgetAttempts } from "./sign-in-attempts.ts";

export const TEMPORARY_HOURS = 24;
/** Every request for a link takes at least this long, so the time does not reveal which accounts exist. */
const LINK_REQUEST_MS = 300;

/** The signed-in account behind a request. The role is read again for each request, never taken from the browser. */
export interface SignedIn { id: number; role: Role; sessionId: number; kind: "dashboard" | "extension"; next: Me["next"] }

export async function findSignedIn(token: string): Promise<SignedIn | undefined> {
  const session = await findSession(token);
  const account = session && (await repository.readAccount(session.accountId));
  if (!session || account?.state !== "active") return undefined;
  return { id: account.id, role: account.role, sessionId: session.id, kind: session.kind, next: nextStep(account, session) };
}

/** Whatever is wrong, the answer is the same, so nobody can learn which accounts exist. */
export async function signIn(name: string, password: string, address: string): Promise<{ token: string; id: number }> {
  const attempt = await countAttempt("sign-in", name, address);
  const account = await repository.findAccount(name);
  const right = await isPassword(account?.passwordHash, password);
  if (!account || !right || account.state !== "active") {
    await attempt.failed({ about: account?.id });
    throw new UserFacingError("The email address or password is wrong.", 401);
  }
  await attempt.succeeded();
  if (account.temporaryPasswordExpired) throw new UserFacingError("This temporary password has expired. Ask your admin for a new one.", 401);
  if (account.hasAuthenticator) return { id: account.id, token: await startSession(account.id, "dashboard", true) };
  await noteSignIn(account.id);
  return { id: account.id, token: await startSession(account.id) };
}

/** The second step. Replaces the half-finished session with a full one. */
export async function confirmSignIn({ id, sessionId }: SignedIn, code: string, address: string): Promise<string> {
  const attempt = await countAttempt("authenticator code", String(id), address);
  const secrets = await repository.readSecrets(id);
  const step = secrets?.authenticatorSecret && (await checkCode(decrypt(secrets.authenticatorSecret), code, secrets.authenticatorLastStep));
  if (!step || !(await repository.useStep(id, step))) {
    await attempt.failed({ about: id, detail: "wrong authenticator code" });
    throw new UserFacingError("This code is wrong or was already used. Enter the newest one.", 401);
  }
  await attempt.succeeded();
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
  const attempt = await countAttempt("password check", String(id));
  if (await isPassword((await repository.readSecrets(id))?.passwordHash, password)) return void (await attempt.succeeded());
  await attempt.failed({ by: id });
  throw new UserFacingError("This password is wrong.", 403);
}

/** Ends all other sessions, because someone else may know the old password. */
export async function changePassword({ id, sessionId }: SignedIn, current: string, password: string) {
  const account = await read(id);
  const way = passwordChange(account);
  if (way === "by link") throw new UserFacingError("This account changes its password only through a link sent by email.", 403);
  if (way === "on screen with the current one") await confirmPassword(id, current);
  const passwordHash = await hashNew(account, password);
  await inTransaction(() => savePassword(account, passwordHash));
  await endSessions(id, { except: sessionId });
}

/** For a forgotten password, a change, or a first one after a temporary password. The answer never says whether there is such an account. */
export async function requestLink(email: string) {
  await countAttempt("password link", email);
  const started = performance.now();
  const account = await repository.findAccount(email);
  if (account?.email && account.state === "active" && passwordChange(account) === "by link") await queueEmail(account.id, "password link");
  await new Promise((resolve) => setTimeout(resolve, LINK_REQUEST_MS - (performance.now() - started)));
}

export async function setPasswordWithLink(token: string, password: string) {
  const id = await findLink(token, "password");
  const account = id === undefined ? undefined : await read(id);
  if (account?.state !== "active") throw linkEnded();
  const passwordHash = await hashNew(account, password); // before the link is used up, so another password can be tried
  await inTransaction(async () => {
    if (!(await useLink(token, "password"))) throw linkEnded();
    await savePassword(account, passwordHash);
  });
  await endSessions(account.id);
}

/** Proves that the new address belongs to this person. */
export async function confirmEmailWithLink(token: string) {
  await inTransaction(async () => {
    const link = await useLink(token, "email");
    if (!link?.newEmail) throw linkEnded();
    await saveEmail(await read(link.id), link.newEmail);
  });
}

const linkEnded = () => new UserFacingError("This link was already used or has expired. Ask for a new one.", 410);

async function hashNew({ id, name, email, username }: repository.StoredAccount, password: string): Promise<string> {
  const problem = passwordProblem(password, [...name.split(/\s+/), username, email?.split("@")[0] ?? null]);
  if (problem) throw new UserFacingError(problem);
  if (await isPassword((await repository.readSecrets(id))?.passwordHash, password)) throw new UserFacingError("Choose a password that is different from the current one.");
  return hashPassword(password);
}

async function savePassword({ id, email, username }: repository.StoredAccount, passwordHash: string) {
  await repository.writePassword(id, passwordHash);
  await endLinks(id);
  await forgetAttempts([email, username, String(id)]);
  await recordActivity("password changed", { by: id });
  await notify(id, email, "password changed");
}

/** Where emails can be sent, the new address counts once the link sent to it was opened. */
export async function changeOwnEmail({ id }: SignedIn, email: string, password: string) {
  await confirmPassword(id, password);
  const account = await read(id);
  if (account.email === email) return;
  const other = await repository.findAccount(email);
  if (other && other.id !== id) throw taken();
  if (await canSendEmail()) await queueEmail(id, "confirm address", email);
  else await saveEmail(account, email);
}

async function saveEmail({ id, name, email: before }: repository.StoredAccount, email: string) {
  if (!(await repository.writeDetails(id, name, email))) throw taken();
  await endLinks(id);
  await recordActivity("email address changed", { by: id });
  await notify(id, before, "address changed");
  publish({ type: "changed", what: "account" }, id);
}

/** Someone at an unlocked screen could otherwise connect their own app and lock the user out. */
export async function startAuthenticator({ id, next }: SignedIn, password: string): Promise<AuthenticatorSetup> {
  if (next !== "authenticator") await confirmPassword(id, password);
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
export async function createAccount(by: number, { role, name, email, way, checksEmail }: NewAccount): Promise<GivenAccess> {
  if (byEmail(way)) await requireEmail();
  const id = await inTransaction(async () => {
    const added = await repository.addAccount({ role, name, email, checksEmail, authenticatorRequired: role === "admin" });
    if (!added) throw taken();
    await recordActivity("account created", { by, about: added, detail: role });
    return added;
  });
  return giveAccess(id, way);
}

const byEmail = (way: AccessWay) => way.startsWith("email");

/** Gives an account without a password a way in. What is emailed is only made when it is sent, so it is never stored readably. */
async function giveAccess(id: number, way: AccessWay): Promise<GivenAccess> {
  if (byEmail(way)) await queueEmail(id, way === "email link" ? "invitation" : "temporary password");
  const link = way === "show link" ? await createLink(await read(id), INVITATION_HOURS) : null;
  const password = way === "show password" ? await newTemporaryPassword(id) : null;
  return { account: await show(id), link, password };
}

export async function newTemporaryPassword(id: number): Promise<string> {
  const password = temporaryPassword();
  await repository.writePassword(id, await hashPassword(password), TEMPORARY_HOURS);
  return password;
}

/** Also how the admin hands over the data from before there were accounts: that account gets a person's name and address. */
export async function changeAccount(by: number, id: number, name: string, email: string) {
  const { email: before } = await read(id);
  await inTransaction(async () => {
    if (!(await repository.writeDetails(id, name, email))) throw taken();
    await recordActivity("account changed", { by, about: id });
    if (before?.toLowerCase() === email.toLowerCase()) return;
    await endLinks(id);
    await notify(id, before, "address changed");
  });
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
    await notify(id, account.email, enabled ? "account enabled" : "account disabled");
  });
  if (!enabled) await endSessions(id);
  publish({ type: "changed", what: "applications" }, id);
}

/** For a forgotten password or a lost phone, or to invite someone again. */
export async function resetAccess(by: number, id: number, way: AccessWay): Promise<GivenAccess> {
  const { email, username } = await read(id);
  if (byEmail(way)) {
    await requireEmail();
    if (!email) throw new UserFacingError("This account has no email address. Enter one first.", 409);
  }
  await inTransaction(async () => {
    await repository.writePassword(id, null);
    await repository.removeAuthenticator(id);
    await endLinks(id);
    await forgetAttempts([email, username, String(id)]);
    await recordActivity("access reset", { by, about: id });
  });
  await endSessions(id);
  return giveAccess(id, way);
}

/** With the check on, a password is changed only through a link sent by email (ACC-5). */
export async function setChecksEmail(by: number, id: number, checksEmail: boolean) {
  const { email } = await read(id);
  if (checksEmail && !email) throw new UserFacingError("This account has no email address. Enter one first.", 409);
  await inTransaction(async () => {
    await repository.writeChecksEmail(id, checksEmail);
    await endLinks(id);
    await recordActivity("email check changed", { by, about: id, detail: checksEmail ? "on" : "off" });
    await notify(id, email, checksEmail ? "email check on" : "email check off");
  });
  publish({ type: "changed", what: "account" }, id);
}

export async function endAllSessions(by: number, id: number) {
  await read(id);
  await endSessions(id);
  await recordActivity("sessions ended", { by, about: id });
}

async function show(id: number): Promise<Account> {
  return (await listAccounts()).find((account) => account.id === id)!;
}

export const readAccount = (id: number) => read(id);
async function read(id: number): Promise<repository.StoredAccount> {
  const account = await repository.readAccount(id);
  if (!account) throw new UserFacingError("This account no longer exists.", 404);
  return account;
}

const taken = () => new UserFacingError("Another account already uses this email address.", 409);
