import { environment } from "../../config/environment.ts";
import { query } from "../../database/postgres/connection.ts";
import { hashToken, newToken } from "./sessions.service.ts";

export const INVITATION_HOURS = 72;
export const LINK_HOURS = 1;

/** Makes a link that works once, and ends earlier ones of its kind. Only a hash is kept. The token stands after "#", which browsers do not send to servers. */
export async function createLink(account: { id: number; role: string }, hours: number, newEmail: string | null = null): Promise<string> {
  const token = newToken();
  await query("delete from one_time_links where account_id = $1 and (new_email is null) = ($2::text is null)", [account.id, newEmail]);
  await query("insert into one_time_links(account_id, token_hash, expires_at, new_email) values ($1, $2, now() + make_interval(hours => $3), $4)", [account.id, hashToken(token), hours, newEmail]);
  return `${environment.publicUrl}${account.role === "admin" ? "/admin" : "/"}#/${newEmail ? "email" : "password"}/${token}`;
}

/** Whose link it is, if it still works. */
export async function findLink(token: string, kind: "password" | "email"): Promise<number | undefined> {
  return (await query<{ id: number }>(`select account_id::int as id from one_time_links where token_hash = $1 and used_at is null and expires_at > now() and (new_email is null) = $2`, [hashToken(token), kind === "password"]))[0]?.id;
}

/** Uses it up. Of two requests at the same moment only one succeeds. Call it in the transaction of the change it allows. */
export async function useLink(token: string, kind: "password" | "email"): Promise<{ id: number; newEmail: string | null } | undefined> {
  return (await query<{ id: number; newEmail: string | null }>(`update one_time_links set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() and (new_email is null) = $2
    returning account_id::int as id, new_email as "newEmail"`, [hashToken(token), kind === "password"]))[0];
}

/** After a change of password or address, earlier links must not undo it. */
export const endLinks = (accountId: number) => query("delete from one_time_links where account_id = $1", [accountId]);
