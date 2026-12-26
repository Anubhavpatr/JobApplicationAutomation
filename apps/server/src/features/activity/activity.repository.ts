import type { Activity, ActivityKind } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

export async function addActivity(kind: string, accountId: number | null, aboutId: number | null, detail: string) {
  await query("insert into activity(kind, account_id, about_id, detail) values ($1, $2, $3, $4)", [kind, accountId, aboutId, detail]);
}

export async function listActivity(kind: ActivityKind | undefined, page: number, pageSize: number): Promise<{ total: number; activity: Activity[] }> {
  const [{ total }] = await query<{ total: number }>("select count(*)::int as total from activity where $1::text is null or kind = $1", [kind ?? null]);
  const activity = await query<Omit<Activity, "at"> & { at: Date }>(`select activity.id::int, at, kind, doer.name as account, about.name as about, detail from activity
    left join accounts doer on doer.id = account_id left join accounts about on about.id = about_id
    where $1::text is null or kind = $1 order by activity.id desc limit $2 offset $3`, [kind ?? null, pageSize, (page - 1) * pageSize]);
  return { total, activity: activity.map((entry) => ({ ...entry, at: entry.at.toISOString() })) };
}
