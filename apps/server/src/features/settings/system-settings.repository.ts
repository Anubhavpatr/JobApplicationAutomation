import { query } from "../../database/postgres/connection.ts";

export async function readSystemSettings(): Promise<unknown> {
  return (await query<{ value: unknown }>("select value from system_settings"))[0]?.value;
}

export async function writeSystemSettings(value: unknown) {
  await query("insert into system_settings(value) values ($1) on conflict (id) do update set value = excluded.value, updated_at = now()", [JSON.stringify(value)]);
}
