import { z } from "zod";
import { environment } from "../../config/environment.ts";
import { newTemporaryPassword, readAccount, TEMPORARY_HOURS } from "../../features/accounts/accounts.service.ts";
import { createLink, INVITATION_HOURS, LINK_HOURS } from "../../features/accounts/one-time-links.ts";
import { writeEmail, type EmailContent, type EmailKind } from "../../features/email/email-texts.ts";
import { sendNow } from "../../features/email/email.service.ts";
import type { StepHandler } from "../step-handlers.ts";

const Input = z.object({ kind: z.string(), to: z.string().optional() });

/** Links and temporary passwords are made here, just before sending, and again if sending is repeated. Only the newest works. */
export const sendEmailStep: StepHandler = async ({ userId, input }) => {
  const { kind, to } = Input.parse(input) as { kind: EmailKind; to?: string };
  const account = await readAccount(userId);
  const address = to ?? account.email;
  if (!address) return;
  const content = await prepare(kind, account, address);
  if (content) await sendNow({ to: address, ...writeEmail(account.name, content) });
};

type Account = Awaited<ReturnType<typeof readAccount>>;

/** Nothing if the email is no longer needed. */
async function prepare(kind: EmailKind, account: Account, address: string): Promise<EmailContent | undefined> {
  const active = account.state === "active";
  switch (kind) {
    case "invitation":
      return active && !account.hasPassword ? { kind, link: await createLink(account, INVITATION_HOURS), hours: INVITATION_HOURS } : undefined;
    case "temporary password":
      if (!active || (account.hasPassword && !account.passwordIsTemporary)) return undefined;
      return { kind, address: `${environment.publicUrl}${account.role === "admin" ? "/admin" : ""}`, password: await newTemporaryPassword(account.id), hours: TEMPORARY_HOURS, byLink: account.checksEmail };
    case "password link":
      return active ? { kind, link: await createLink(account, LINK_HOURS), hours: LINK_HOURS } : undefined;
    case "confirm address":
      return active ? { kind, link: await createLink(account, LINK_HOURS, address), hours: LINK_HOURS } : undefined;
    default:
      return { kind };
  }
}
