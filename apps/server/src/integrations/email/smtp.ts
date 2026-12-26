import type { EmailSettings } from "@jobpilot/contracts";
import nodemailer from "nodemailer";
import { callService } from "../../tracing/call-service.ts";

export interface MailServer extends EmailSettings { password: string }
export interface Email { to: string; subject: string; text: string }

/** Its message is for the admin and names no person. */
export class EmailError extends Error { override name = "EmailError"; }

const TIMEOUT_MS = 20_000;
const THIS_COMPUTER = ["localhost", "127.0.0.1", "::1"];

/** Sends one email, always encrypted (MAIL-1). Only a test server on this computer may do without, or have a certificate of its own. */
export async function sendEmail({ host, port, connection, sender, username, password }: MailServer, { to, subject, text }: Email) {
  const local = THIS_COMPUTER.includes(host.toLowerCase());
  const transport = nodemailer.createTransport({
    host, port, secure: connection === "secure", requireTLS: !local, tls: { minVersion: "TLSv1.2", rejectUnauthorized: !local },
    ...(username ? { auth: { user: username, pass: password } } : {}),
    connectionTimeout: TIMEOUT_MS / 2, greetingTimeout: TIMEOUT_MS / 2, socketTimeout: TIMEOUT_MS, disableFileAccess: true, disableUrlAccess: true,
  });
  try {
    await callService({ service: "email", operation: "send", timeoutMs: TIMEOUT_MS }, (signal) => {
      signal.addEventListener("abort", () => transport.close());
      return Promise.race([
        transport.sendMail({ from: { name: "JobPilot", address: sender }, to: { name: "", address: to }, subject, text }),
        new Promise<never>((_, reject) => { signal.addEventListener("abort", () => reject(signal.reason as Error)); }),
      ]);
    });
  } catch (error) {
    throw new EmailError(explain(error), { cause: error });
  } finally {
    transport.close();
  }
}

function explain(error: unknown): string {
  const { code, command } = error as { code?: string; command?: string };
  if (code === "EAUTH") return "The mail server refused the username or password.";
  if (code === "ETLS" || (code === "ESOCKET" && /certificate|SSL|TLS/i.test((error as Error).message)) || command === "STARTTLS") return "No encrypted connection to the mail server was possible, so nothing was sent. Check the port and type of connection.";
  if (code === "EENVELOPE") return "The mail server refused the sender or the recipient.";
  if (code === "EDNS" || code === "ENOTFOUND") return "The mail server's address was not found.";
  return "The mail server did not answer or refused the email. Check the address, port and type of connection.";
}
