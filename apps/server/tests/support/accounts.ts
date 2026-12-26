import { query } from "../../src/database/postgres/connection.ts";
import { hashPassword } from "../../src/features/accounts/passwords.ts";
import { startSession } from "../../src/features/accounts/sessions.service.ts";

export const PASSWORD = "correct horse battery";
let hash: string | undefined;

export interface TestAccount { id: number; email: string; token: string; headers: { host: string; cookie: string } }

/** Creates an account that is ready to use, and signs it in. */
export async function addTestAccount(name = "Asha", role: "user" | "admin" = "user"): Promise<TestAccount> {
  hash ??= await hashPassword(PASSWORD);
  const email = `${name.toLowerCase()}@example.com`;
  const [{ id }] = await query<{ id: number }>("insert into accounts(role, name, email, password_hash) values ($1, $2, $3, $4) returning id::int", [role, name, email, hash]);
  const token = await startSession(id);
  return { id, email, token, headers: { host: "localhost:4100", cookie: `jobpilot_session=${token}` } };
}

export async function removeAccounts() {
  await query("truncate accounts, activity, system_settings, sign_in_attempts, email_settings, shared_ai_keys, provider_status restart identity cascade");
  // The imitated AI is on this computer, which a custom provider may only reach if the admin allows it.
  await query(`insert into system_settings(value) values ('{"allowLocalAddresses": true}')`);
}
