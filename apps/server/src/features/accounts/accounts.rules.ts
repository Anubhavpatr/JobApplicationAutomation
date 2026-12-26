import type { Me } from "@jobpilot/contracts";

export interface PasswordState { hasPassword: boolean; passwordIsTemporary: boolean; checksEmail: boolean }

/** Which way of setting a password is allowed: the table "Email check per account" in intent.md. */
export function passwordChange({ hasPassword, passwordIsTemporary, checksEmail }: PasswordState): "by link" | "on screen" | "on screen with the current one" {
  if (checksEmail || !hasPassword) return "by link";
  return passwordIsTemporary ? "on screen" : "on screen with the current one";
}

/** What an account has to do before anything else works. */
export function nextStep(account: { passwordIsTemporary: boolean; hasAuthenticator: boolean; authenticatorRequired: boolean }, session: { needsCode: boolean }): Me["next"] {
  if (session.needsCode) return "code";
  if (account.passwordIsTemporary) return "password";
  return account.authenticatorRequired && !account.hasAuthenticator ? "authenticator" : null;
}

/** Without this admin nobody could manage JobPilot. The others count only if they have finished setting up and can sign in. */
export const isLastAdmin = (account: { role: string; state: string }, otherWorkingAdmins: number) => account.role === "admin" && account.state === "active" && otherWorkingAdmins === 0;
