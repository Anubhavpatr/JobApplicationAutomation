import type { JobBoardId } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

export interface StoredSource { id: number; board: JobBoardId; companyId: string; company: string; checkedAt: Date | null; problem: string | null }
const COLUMNS = `id::int, board, company_id as "companyId", company, checked_at as "checkedAt", problem`;

export const listSources = (userId: number) => query<StoredSource & { enabled: boolean }>(`select ${COLUMNS},
  not exists (select 1 from sources_turned_off off where off.user_id = $1 and off.source_id = sources.id) as enabled from sources order by lower(company), id`, [userId]);

export async function readSource(id: number): Promise<StoredSource | undefined> {
  return (await query<StoredSource>(`select ${COLUMNS} from sources where id = $1`, [id]))[0];
}

/** Sources already stored are left as they are. */
export async function addMissing(sources: { board: JobBoardId; companyId: string; company: string }[]) {
  await query(`insert into sources(board, company_id, company) select x.board, x."companyId", x.company
    from jsonb_to_recordset($1::jsonb) x(board text, "companyId" text, company text) on conflict do nothing`, [JSON.stringify(sources)]);
}

/** Everyone can use an added board. For the user who added it, it is also turned on again. */
export async function addOrEnable(userId: number, board: JobBoardId, companyId: string, company: string): Promise<number> {
  const [{ id }] = await query<{ id: number }>(`insert into sources(board, company_id, company) values ($1, $2, $3)
    on conflict (board, company_id) do update set company_id = excluded.company_id returning id::int`, [board, companyId, company]);
  await setEnabled(userId, id, true);
  return id;
}

/** Counts only for this user. Returns false if there is no such board. */
export async function setEnabled(userId: number, id: number, enabled: boolean): Promise<boolean> {
  if (enabled) await query("delete from sources_turned_off where user_id = $1 and source_id = $2", [userId, id]);
  else await query("insert into sources_turned_off(user_id, source_id) select $1, id from sources where id = $2 on conflict do nothing", [userId, id]);
  return (await query("select 1 from sources where id = $1", [id])).length > 0;
}

/** A board is read while at least one active user has it turned on. */
export async function dueSources(hours: number): Promise<number[]> {
  return (await query<{ id: number }>(`select id::int from sources where exists (select 1 from accounts a where a.role = 'user' and a.state = 'active'
      and not exists (select 1 from sources_turned_off off where off.user_id = a.id and off.source_id = sources.id)) and (checked_at is null or checked_at < now() - make_interval(hours => $1))
    order by checked_at nulls first, id`, [hours])).map((row) => row.id);
}

export async function recordCheck(id: number, problem: string | null, company?: string) {
  await query("update sources set checked_at = now(), problem = $2, company = coalesce($3, company) where id = $1", [id, problem, company ?? null]);
}
