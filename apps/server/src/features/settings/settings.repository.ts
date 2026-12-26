import type { ProviderId } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

export async function readSettings(userId: number): Promise<unknown> {
  return (await query<{ value: unknown }>("select value from user_settings where user_id = $1", [userId]))[0]?.value;
}

export async function writeSettings(userId: number, value: unknown) {
  await query("insert into user_settings(user_id, value) values ($1, $2) on conflict (user_id) do update set value = excluded.value, updated_at = now()", [userId, JSON.stringify(value)]);
}

export async function readEncryptedKey(userId: number, provider: ProviderId): Promise<string | undefined> {
  return (await query<{ encrypted_key: string }>("select encrypted_key from own_ai_keys where user_id = $1 and provider = $2", [userId, provider]))[0]?.encrypted_key;
}

export async function writeEncryptedKey(userId: number, provider: ProviderId, encryptedKey: string) {
  await query(`insert into own_ai_keys(user_id, provider, encrypted_key) values ($1, $2, $3)
    on conflict (user_id, provider) do update set encrypted_key = excluded.encrypted_key, updated_at = now()`, [userId, provider, encryptedKey]);
}

export async function deleteKey(userId: number, provider: ProviderId) {
  await query("delete from own_ai_keys where user_id = $1 and provider = $2", [userId, provider]);
}
