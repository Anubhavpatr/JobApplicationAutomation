import { query } from "../../database/postgres/connection.ts";

export async function readEmailSettings(): Promise<{ value: unknown; encryptedPassword: string | null } | undefined> {
  return (await query<{ value: unknown; encryptedPassword: string | null }>(`select value, encrypted_password as "encryptedPassword" from email_settings`))[0];
}

export async function writeEmailSettings(value: unknown, encryptedPassword: string | null) {
  await query("insert into email_settings(value, encrypted_password) values ($1, $2) on conflict (id) do update set value = excluded.value, encrypted_password = excluded.encrypted_password, updated_at = now()",
    [JSON.stringify(value), encryptedPassword]);
}

export const deleteEmailSettings = () => query("delete from email_settings");
