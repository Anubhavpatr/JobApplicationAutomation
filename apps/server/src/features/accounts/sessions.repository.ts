import { query } from "../../database/postgres/connection.ts";

export type SessionKind = "dashboard" | "extension";
export interface Session { id: number; accountId: number; kind: SessionKind; needsCode: boolean; createdAt: Date; usedAt: Date }
const COLUMNS = `id::int, account_id::int as "accountId", kind, needs_code as "needsCode", created_at as "createdAt", used_at as "usedAt"`;

export async function addSession(accountId: number, tokenHash: string, kind: SessionKind, needsCode: boolean): Promise<number> {
  return (await query<{ id: number }>("insert into sessions(account_id, token_hash, kind, needs_code) values ($1, $2, $3, $4) returning id::int", [accountId, tokenHash, kind, needsCode]))[0].id;
}

/** Finds a session that is still valid. One that waits for a code lives only for minutes. */
export async function findSession(tokenHash: string, idleDays: number, longestDays: number, codeMinutes: number): Promise<Session | undefined> {
  return (await query<Session>(`select ${COLUMNS} from sessions where token_hash = $1 and used_at > now() - make_interval(days => $2)
    and created_at > now() - make_interval(days => $3) and (not needs_code or created_at > now() - make_interval(mins => $4))`, [tokenHash, idleDays, longestDays, codeMinutes]))[0];
}

/** Written at most once a minute, so that reading a page does not cost a write for each request. */
export async function markUsed(id: number) {
  await query("update sessions set used_at = now() where id = $1 and used_at < now() - interval '1 minute'", [id]);
}

export const deleteSession = (id: number) => query("delete from sessions where id = $1", [id]);

/** Ends the sessions of an account, except the one given. Returns those that ended. */
export async function deleteSessions(accountId: number, { except = null, kind = null }: { except?: number | null; kind?: SessionKind | null } = {}): Promise<number[]> {
  return (await query<{ id: number }>("delete from sessions where account_id = $1 and id is distinct from $2 and ($3::text is null or kind = $3) returning id::int", [accountId, except, kind])).map(({ id }) => id);
}

export const listSessions = (accountId: number, kind: SessionKind) =>
  query<Session>(`select ${COLUMNS} from sessions where account_id = $1 and kind = $2 order by id desc`, [accountId, kind]);

export async function deleteOwnSession(accountId: number, id: number, kind: SessionKind): Promise<boolean> {
  return (await query("delete from sessions where account_id = $1 and id = $2 and kind = $3 returning id", [accountId, id, kind])).length > 0;
}

export async function deleteOldSessions(idleDays: number, longestDays: number) {
  await query("delete from sessions where used_at < now() - make_interval(days => $1) or created_at < now() - make_interval(days => $2)", [idleDays, longestDays]);
}
