import { query } from "../../database/postgres/connection.ts";

export async function addActivity(kind: string, accountId: number | null, aboutId: number | null, detail: string) {
  await query("insert into activity(kind, account_id, about_id, detail) values ($1, $2, $3, $4)", [kind, accountId, aboutId, detail]);
}
