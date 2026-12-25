import type { JobBoardId } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

export interface StoredSource { id: number; board: JobBoardId; companyId: string; company: string; enabled: boolean; checkedAt: Date | null; problem: string | null }
const COLUMNS = `id::int, board, company_id as "companyId", company, enabled, checked_at as "checkedAt", problem`;

export const listSources = () => query<StoredSource>(`select ${COLUMNS} from sources order by lower(company), id`);

export async function readSource(id: number): Promise<StoredSource | undefined> {
  return (await query<StoredSource>(`select ${COLUMNS} from sources where id = $1`, [id]))[0];
}

/** Sources already stored are left as they are, so a board the user turned off stays off. */
export async function addMissing(sources: { board: JobBoardId; companyId: string; company: string }[]) {
  await query(`insert into sources(board, company_id, company) select x.board, x."companyId", x.company
    from jsonb_to_recordset($1::jsonb) x(board text, "companyId" text, company text) on conflict do nothing`, [JSON.stringify(sources)]);
}

export async function addOrEnable(board: JobBoardId, companyId: string, company: string): Promise<number> {
  return (await query<{ id: number }>(`insert into sources(board, company_id, company) values ($1, $2, $3)
    on conflict (board, company_id) do update set enabled = true returning id::int`, [board, companyId, company]))[0].id;
}

export async function setEnabled(id: number, enabled: boolean): Promise<boolean> {
  return (await query("update sources set enabled = $2 where id = $1 returning id", [id, enabled])).length > 0;
}

export async function dueSources(hours: number): Promise<number[]> {
  return (await query<{ id: number }>(`select id::int from sources where enabled and (checked_at is null or checked_at < now() - make_interval(hours => $1))
    order by checked_at nulls first, id`, [hours])).map((row) => row.id);
}

export async function recordCheck(id: number, problem: string | null, company?: string) {
  await query("update sources set checked_at = now(), problem = $2, company = coalesce($3, company) where id = $1", [id, problem, company ?? null]);
}
