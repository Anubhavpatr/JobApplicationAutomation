import { query } from "../../database/postgres/connection.ts";

export async function writeCode(userId: number, codeHash: string, minutes: number): Promise<Date> {
  return (await query<{ expiresAt: Date }>(`insert into extension_codes(account_id, code_hash, expires_at) values ($1, $2, now() + make_interval(mins => $3))
    on conflict (account_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at returning expires_at as "expiresAt"`, [userId, codeHash, minutes]))[0].expiresAt;
}

/** Deletes the code, so it works once, and returns whose it was. */
export async function takeCode(codeHash: string): Promise<number | undefined> {
  return (await query<{ id: number }>(`delete from extension_codes using accounts where code_hash = $1 and expires_at > now()
    and accounts.id = account_id and accounts.state = 'active' and accounts.role = 'user' returning account_id::int as id`, [codeHash]))[0]?.id;
}
