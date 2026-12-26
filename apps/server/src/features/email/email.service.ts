import { EmailSettingsSchema, type EmailSettings, type EmailView } from "@jobpilot/contracts";
import { decrypt, encrypt } from "../../config/encryption.ts";
import { environment } from "../../config/environment.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { type Email, type MailServer, sendEmail } from "../../integrations/email/smtp.ts";
import { recordActivity } from "../activity/activity.service.ts";
import { addSteps } from "../steps/steps.service.ts";
import type { EmailKind } from "./email-texts.ts";
import * as repository from "./email.repository.ts";

/** Details from the admin page count first, then those in .env. */
async function mailServer(): Promise<{ source: EmailView["source"]; settings: EmailSettings | null; password: () => string }> {
  const saved = await repository.readEmailSettings();
  if (saved) return { source: "saved", settings: EmailSettingsSchema.parse(saved.value), password: () => readable(saved.encryptedPassword) };
  const { password, ...details } = environment.smtp;
  const settings = EmailSettingsSchema.safeParse(details).data;
  return settings ? { source: "environment", settings, password: () => password } : { source: "none", settings: null, password: () => "" };
}

function readable(encrypted: string | null): string {
  try {
    return encrypted ? decrypt(encrypted) : "";
  } catch {
    throw new UserFacingError("The saved mail password can no longer be read. An admin has to enter it again.", 409);
  }
}

export async function getEmailView(): Promise<EmailView> {
  const saved = await repository.readEmailSettings();
  const { source, settings } = await mailServer();
  return { source, settings, hasPassword: Boolean(saved ? saved.encryptedPassword : settings && environment.smtp.password) };
}

export const canSendEmail = async () => (await mailServer()).settings !== null;
export async function requireEmail() {
  if (!(await canSendEmail())) throw new UserFacingError("Emails cannot be sent yet. Enter a mail server on the page Email first.", 409);
}

/** Without a new password the saved one stays, but only for the same server, so that it is never sent to another one. */
export async function saveEmailSettings(by: number, settings: EmailSettings, password?: string) {
  const saved = await repository.readEmailSettings();
  const before = saved && EmailSettingsSchema.safeParse(saved.value).data;
  const same = before?.host === settings.host && before.username === settings.username;
  if (!password && saved?.encryptedPassword && !same && settings.username) throw new UserFacingError("Enter the mail password again, because the server or username changed.");
  const encrypted = password ? encrypt(password) : same ? (saved?.encryptedPassword ?? null) : null;
  await repository.writeEmailSettings(settings, encrypted);
  await recordActivity("email settings changed", { by });
}

/** Returns to the details in .env, if there are any. */
export async function removeEmailSettings(by: number) {
  await repository.deleteEmailSettings();
  await recordActivity("email settings changed", { by });
}

/** At once and not as a step, because the admin waits for the mail server's answer. */
export async function sendTestEmail(to: string) {
  await requireEmail();
  try {
    await sendNow({ to, subject: "JobPilot can send emails", text: "This is a test email from JobPilot. The mail server works." });
  } catch (error) {
    throw error instanceof UserFacingError ? error : new UserFacingError((error as Error).message, 502);
  }
}

/** While no mail server is set up, the step waits. */
export async function sendNow(email: Email) {
  const { settings, password } = await mailServer();
  if (!settings) throw new UserFacingError("No mail server is set up.", 409);
  await sendEmail({ ...settings, password: password() } satisfies MailServer, email);
}

/** Sends an email as a step. Only its kind is stored. `to` is for an address that is not, or no longer, the account's. */
export const queueEmail = async (accountId: number, kind: EmailKind, to?: string) => { await addSteps([{ kind: "send_email", userId: accountId, input: { kind, to } }]); };

/** For changes the owner should hear about, where email is set up. */
export async function notify(accountId: number, email: string | null, kind: EmailKind) {
  if (email && (await canSendEmail())) await queueEmail(accountId, kind, email);
}
