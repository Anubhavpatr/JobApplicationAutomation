import type { Role } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

export interface StoredAccount {
  id: number; role: Role; name: string; username: string | null; email: string | null; state: "active" | "disabled";
  hasPassword: boolean; passwordIsTemporary: boolean; temporaryPasswordExpired: boolean; checksEmail: boolean;
  hasAuthenticator: boolean; authenticatorRequired: boolean; holdsMovedData: boolean; createdAt: Date; signedInAt: Date | null;
}
export interface Secrets { passwordHash: string | null; authenticatorSecret: string | null; newAuthenticatorSecret: string | null; authenticatorLastStep: number }

const COLUMNS = `id::int, role, name, username, email, state, password_hash is not null as "hasPassword", password_is_temporary as "passwordIsTemporary",
  password_is_temporary and temporary_until < now() as "temporaryPasswordExpired", checks_email as "checksEmail", authenticator_secret is not null as "hasAuthenticator",
  authenticator_required as "authenticatorRequired", holds_moved_data as "holdsMovedData", created_at as "createdAt", signed_in_at as "signedInAt"`;
const SECRETS = `password_hash as "passwordHash", authenticator_secret as "authenticatorSecret", new_authenticator_secret as "newAuthenticatorSecret", authenticator_last_step::float8 as "authenticatorLastStep"`;

export const readAccount = async (id: number) => (await query<StoredAccount>(`select ${COLUMNS} from accounts where id = $1`, [id]))[0] as StoredAccount | undefined;
export const readSecrets = async (id: number) => (await query<Secrets>(`select ${SECRETS} from accounts where id = $1`, [id]))[0] as Secrets | undefined;

/** By email address, or by the username of the first admin. */
export const findAccount = async (name: string) =>
  (await query<StoredAccount & Secrets>(`select ${COLUMNS}, ${SECRETS} from accounts where lower(email) = lower($1) or lower(username) = lower($1)`, [name]))[0] as (StoredAccount & Secrets) | undefined;

export const listAccounts = () => query<StoredAccount & { applications: number }>(`select ${COLUMNS}, (select count(*)::int from applications where user_id = accounts.id) as applications from accounts order by role, lower(name), id`);

interface NewAccount { role: Role; name: string; username?: string; email?: string; authenticatorRequired: boolean; checksEmail?: boolean; passwordHash?: string }

/** Returns nothing if the email address or username is taken. */
export async function addAccount({ role, name, username, email, passwordHash, authenticatorRequired, checksEmail = false }: NewAccount): Promise<number | undefined> {
  return (await query<{ id: number }>(`insert into accounts(role, name, username, email, password_hash, authenticator_required, checks_email)
    values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing returning id::int`,
    [role, name, username ?? null, email ?? null, passwordHash ?? null, authenticatorRequired, checksEmail]))[0]?.id;
}

/** Without a hash, nobody can sign in until a new password is set. */
export async function writePassword(id: number, passwordHash: string | null, temporaryHours: number | null = null) {
  await query(`update accounts set password_hash = $2, password_is_temporary = $3::int is not null, temporary_until = now() + make_interval(hours => $3) where id = $1`, [id, passwordHash, temporaryHours]);
}

/** Returns false if another account already has this email address. */
export async function writeDetails(id: number, name: string, email: string): Promise<boolean> {
  return (await query(`update accounts set name = $2, email = $3 where id = $1 and not exists (select 1 from accounts other where lower(other.email) = lower($3) and other.id <> $1) returning id`, [id, name, email])).length > 0;
}

export const writeState = (id: number, state: "active" | "disabled") => query("update accounts set state = $2 where id = $1", [id, state]);
export const writeChecksEmail = (id: number, checksEmail: boolean) => query("update accounts set checks_email = $2 where id = $1", [id, checksEmail]);
export const deleteAccount = (id: number) => query("delete from accounts where id = $1", [id]);
export const writeSignedIn = (id: number) => query("update accounts set signed_in_at = now() where id = $1", [id]);
export const writeNewSecret = (id: number, encryptedSecret: string) => query("update accounts set new_authenticator_secret = $2 where id = $1", [id, encryptedSecret]);
export const removeAuthenticator = (id: number) => query("update accounts set authenticator_secret = null, new_authenticator_secret = null where id = $1", [id]);

export const listWorkingUsers = async () => (await query<{ id: number }>("select id::int from accounts where role = 'user' and state = 'active' order by id")).map(({ id }) => id);

/** The new secret counts only once a code proved that the app has it. */
export const acceptNewSecret = (id: number, step: number) =>
  query("update accounts set authenticator_secret = new_authenticator_secret, new_authenticator_secret = null, authenticator_last_step = $2 where id = $1", [id, step]);

/** Two requests with the same code: only one of them succeeds. */
export async function useStep(id: number, step: number): Promise<boolean> {
  return (await query("update accounts set authenticator_last_step = $2 where id = $1 and authenticator_last_step < $2 returning id", [id, step])).length > 0;
}

/** Locks the admins, so that two of them cannot disable each other at the same moment. Call it inside a transaction. */
export async function countOtherWorkingAdmins(id: number): Promise<number> {
  const admins = await query<{ id: number; works: boolean }>(`select id::int, state = 'active' and password_hash is not null and not password_is_temporary and (not authenticator_required or authenticator_secret is not null) as works
    from accounts where role = 'admin' order by id for update`);
  return admins.filter((admin) => admin.works && admin.id !== id).length;
}

export const findFirstAdmin = async () => (await query<StoredAccount>(`select ${COLUMNS} from accounts where role = 'admin' order by username is null, id limit 1`))[0] as StoredAccount | undefined;
