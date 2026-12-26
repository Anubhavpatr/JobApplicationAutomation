import { query } from "../../database/postgres/connection.ts";

export async function readSettings(userId: number): Promise<unknown> {
  return (await query<{ value: unknown }>("select value from user_settings where user_id = $1", [userId]))[0]?.value;
}

export async function writeSettings(userId: number, value: unknown) {
  await query("insert into user_settings(user_id, value) values ($1, $2) on conflict (user_id) do update set value = excluded.value, updated_at = now()", [userId, JSON.stringify(value)]);
}
