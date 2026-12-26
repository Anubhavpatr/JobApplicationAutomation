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
const Token = z.string().min(20).max(200);
export const LinkPasswordSchema = z.object({ token: Token, password: NewPasswordSchema });
export const LinkSchema = z.object({ token: Token });
export const LinkRequestSchema = z.object({ email: Email });

/** What a signed-in browser may know about its account, and what it still has to do before anything else works. */
export const MeSchema = z.object({
  id: z.number(), role: RoleSchema, name: z.string(), email: z.string().nullable(),
  checksEmail: z.boolean(), hasAuthenticator: z.boolean(),
  next: z.enum(["code", "password", "authenticator"]).nullable(),
});
export type Me = z.infer<typeof MeSchema>;

/** Empty only for an admin who sets it up for the first time, right after signing in. */
export const AuthenticatorStartSchema = z.object({ password: z.string().max(LONGEST_PASSWORD).default("") });
export const AuthenticatorSetupSchema = z.object({ secret: z.string(), address: z.string() });
export type AuthenticatorSetup = z.infer<typeof AuthenticatorSetupSchema>;

export const AccountSchema = z.object({
  id: z.number(), role: RoleSchema, name: z.string(), email: z.string().nullable(), username: z.string().nullable(), state: z.enum(["active", "disabled"]),
  hasPassword: z.boolean(), passwordIsTemporary: z.boolean(), checksEmail: z.boolean(), hasAuthenticator: z.boolean(), holdsMovedData: z.boolean(),
  createdAt: z.string(), signedInAt: z.string().nullable(), /** Counts only. The admin never sees what is in them. */ applications: z.number(),
});
export type Account = z.infer<typeof AccountSchema>;
export const AccountListSchema = z.object({ accounts: z.array(AccountSchema) });

/** How the first password reaches someone: by email, or shown to the admin once to pass on in person. */
export const ACCESS_WAYS = ["email link", "email password", "show link", "show password"] as const;
const AccessWay = z.enum(ACCESS_WAYS);
export type AccessWay = z.infer<typeof AccessWay>;
export const AccessInputSchema = z.object({ way: AccessWay });

export const NewAccountSchema = z.object({
  role: RoleSchema.default("user"), name: z.string().trim().min(1, "Enter a name").max(120), email: Email, way: AccessWay,
  /** Whether the password is changed only through a link sent by email. */
  checksEmail: z.boolean().default(true),
});
export const EmailCheckSchema = z.object({ checksEmail: z.boolean() });
export type NewAccount = z.infer<typeof NewAccountSchema>;
export const AccountChangeSchema = z.object({ name: NewAccountSchema.shape.name, email: Email });
export const AccountStateSchema = z.object({ enabled: z.boolean() });

/** A password or link is shown to the admin once. Both are null if an email is on its way. */
export const GivenAccessSchema = z.object({ account: AccountSchema, password: z.string().nullable(), link: z.string().nullable() });
export type GivenAccess = z.infer<typeof GivenAccessSchema>;

export const DoneSchema = z.object({ done: z.literal(true) });
