import { z } from "zod";

export const SHORTEST_PASSWORD = 12;
const LONGEST_PASSWORD = 200; // hashing a very long text would keep the backend busy

export const RoleSchema = z.enum(["user", "admin"]);
export type Role = z.infer<typeof RoleSchema>;

const Password = z.string().min(1, "Enter your password").max(LONGEST_PASSWORD, "This password is too long");
export const NewPasswordSchema = z.string().min(SHORTEST_PASSWORD, `Use at least ${SHORTEST_PASSWORD} characters`).max(LONGEST_PASSWORD, "This password is too long");
const Code = z.string().trim().regex(/^\d{6}$/, "Enter the 6 digits from your authenticator app");
const Email = z.email("Enter an email address").max(254);

export const SignInSchema = z.object({ name: z.string().trim().min(1, "Enter your email address").max(254), password: Password });
export const CodeInputSchema = z.object({ code: Code });
/** For actions that ask for the password again. */
export const ConfirmSchema = z.object({ password: Password });
export const EmailChangeSchema = ConfirmSchema.extend({ email: Email });

/** `current` is not needed while a temporary password is being replaced, because the user has just signed in with it. */
export const PasswordChangeSchema = z.object({ current: z.string().max(LONGEST_PASSWORD).default(""), password: NewPasswordSchema });
export const LinkPasswordSchema = z.object({ token: z.string().min(20).max(200), password: NewPasswordSchema });

/** What a signed-in browser may know about its account, and what it still has to do before anything else works. */
export const MeSchema = z.object({
  id: z.number(), role: RoleSchema, name: z.string(), email: z.string().nullable(),
  checksEmail: z.boolean(), hasAuthenticator: z.boolean(),
  next: z.enum(["code", "password", "authenticator"]).nullable(),
});
export type Me = z.infer<typeof MeSchema>;

export const AuthenticatorSetupSchema = z.object({ secret: z.string(), address: z.string() });
export type AuthenticatorSetup = z.infer<typeof AuthenticatorSetupSchema>;

export const AccountSchema = z.object({
  id: z.number(), role: RoleSchema, name: z.string(), email: z.string().nullable(), username: z.string().nullable(), state: z.enum(["active", "disabled"]),
  hasPassword: z.boolean(), passwordIsTemporary: z.boolean(), checksEmail: z.boolean(), hasAuthenticator: z.boolean(), holdsMovedData: z.boolean(),
  createdAt: z.string(), signedInAt: z.string().nullable(), /** Counts only. The admin never sees what is in them. */ applications: z.number(),
});
export type Account = z.infer<typeof AccountSchema>;
export const AccountListSchema = z.object({ accounts: z.array(AccountSchema) });

export const NewAccountSchema = z.object({ role: RoleSchema.default("user"), name: z.string().trim().min(1, "Enter a name").max(120), email: Email });
export type NewAccount = z.infer<typeof NewAccountSchema>;
export const AccountChangeSchema = z.object({ name: NewAccountSchema.shape.name, email: Email });
export const AccountStateSchema = z.object({ enabled: z.boolean() });

/** The password is shown to the admin once, to pass on in person. */
export const TemporaryPasswordSchema = z.object({ account: AccountSchema, password: z.string() });
export type TemporaryPassword = z.infer<typeof TemporaryPasswordSchema>;

export const DoneSchema = z.object({ done: z.literal(true) });
