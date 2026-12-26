import type { Email } from "../../integrations/email/smtp.ts";

/** What an email needs besides the name. Links and passwords exist only from here to the mail server. */
export type EmailContent =
  | { kind: "invitation"; link: string; hours: number }
  | { kind: "temporary password"; address: string; password: string; hours: number; byLink: boolean }
  | { kind: "password link"; link: string; hours: number }
  | { kind: "confirm address"; link: string; hours: number }
  | { kind: "password changed" | "address changed" | "email check on" | "email check off" | "account disabled" | "account enabled" };
export type EmailKind = EmailContent["kind"];

const NOT_YOU = "If this was not you, tell your admin at once.";
const period = (hours: number) => (hours === 1 ? "1 hour" : `${hours} hours`);

/** Plain text only. Never holds a resume, an answer or an API key (MAIL-3). */
export function writeEmail(name: string, content: EmailContent): Omit<Email, "to"> {
  const [subject, ...paragraphs] = wording(content);
  return { subject, text: [`Hello ${name},`, ...paragraphs, "JobPilot"].join("\n\n") };
}

function wording(content: EmailContent): [subject: string, ...paragraphs: string[]] {
  switch (content.kind) {
    case "invitation":
      return ["Your JobPilot account", "An account was made for you. Open this link to choose your password:", content.link, `It works once, for ${period(content.hours)}.`];
    case "temporary password":
      return ["Your JobPilot password", `You can sign in to JobPilot at ${content.address} with this email address and the temporary password:`, content.password,
        `It works for ${period(content.hours)}. ${content.byLink ? "After signing in, you get a link by email to choose your own." : "After signing in, you choose your own."}`];
    case "password link":
      return ["Choose a new JobPilot password", "Open this link to choose a new password:", content.link, `It works once, for ${period(content.hours)}. If you did not ask for it, ignore this email. Your password stays as it is.`];
    case "confirm address":
      return ["Confirm your email address for JobPilot", "Open this link to use this email address for your JobPilot account:", content.link, `It works once, for ${period(content.hours)}. If you did not ask for it, ignore this email.`];
    case "password changed":
      return ["Your JobPilot password was changed", `The password of your account was changed. ${NOT_YOU}`];
    case "address changed":
      return ["Your JobPilot email address was changed", `Your account now uses another email address, and this one no longer works for signing in. ${NOT_YOU}`];
    case "email check on":
      return ["Your JobPilot account was changed", "From now on, your password can only be changed through a link sent to this address."];
    case "email check off":
      return ["Your JobPilot account was changed", "From now on, you change your password in JobPilot itself, with your current one."];
    case "account disabled":
      return ["Your JobPilot account was disabled", "Your admin disabled your account. You cannot sign in, and no more applications are sent. Your data is kept."];
    case "account enabled":
      return ["Your JobPilot account works again", "Your admin enabled your account. You can sign in as before."];
  }
}
