import { z } from "zod";

/** "secure" is encrypted from the first byte, usually port 465. "standard" switches to encryption before anything is sent, usually port 587. */
export const EmailSettingsSchema = z.object({
  host: z.string().trim().min(1, "Enter the address of the mail server").max(253).regex(/^[a-z0-9.:-]+$/i, "Enter only the address, such as smtp.example.com"),
  port: z.number("Enter a port number").int("Enter a port number").min(1, "Enter a port number").max(65535, "Enter a port number"),
  connection: z.enum(["secure", "standard"]),
  sender: z.email("Enter the email address that emails come from").max(254),
  username: z.string().trim().max(254),
});
export type EmailSettings = z.infer<typeof EmailSettingsSchema>;

/** Without a password, the saved one stays. */
export const EmailSettingsInputSchema = z.object({ settings: EmailSettingsSchema, password: z.string().max(500).optional() });

/** `source` says where the details in use come from. The mail password is never sent to a client. */
export const EmailViewSchema = z.object({ settings: EmailSettingsSchema.nullable(), source: z.enum(["saved", "environment", "none"]), hasPassword: z.boolean() });
export type EmailView = z.infer<typeof EmailViewSchema>;
export const TestEmailSchema = z.object({ to: z.email("Enter an email address").max(254) });
