import { createInterface } from "node:readline/promises";
import { pool } from "../database/postgres/connection.ts";
import { resetFirstAdmin } from "../features/accounts/first-admin.ts";

// Sets a new password for the first admin. Run with "npm run reset-admin", while Docker is running.
const terminal = createInterface({ input: process.stdin, output: process.stdout });
try {
  const password = await terminal.question("New password for the first admin (it is shown while you type): ");
  const name = await resetFirstAdmin(password);
  console.log(`Done. Sign in as "${name}" with the new password. All earlier sessions have ended, and an authenticator code is no longer needed.`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  terminal.close();
  await pool.end();
}
