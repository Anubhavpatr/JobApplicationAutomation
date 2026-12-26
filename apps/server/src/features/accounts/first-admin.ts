import { environment } from "../../config/environment.ts";
import { recordActivity } from "../activity/activity.service.ts";
import * as repository from "./accounts.repository.ts";
import { hashPassword, passwordProblem } from "./passwords.ts";
import { endSessions } from "./sessions.service.ts";

/**
 * Creates the first admin from ADMIN_USERNAME and ADMIN_PASSWORD (ACC-2). Once any admin exists, these values are ignored,
 * so a restart never resets a password. Returns what to tell the person at the terminal.
 */
export async function createFirstAdmin(): Promise<{ created: boolean; message?: string }> {
  if (await repository.findFirstAdmin()) return { created: false };
  const { adminUsername: username, adminPassword: password } = environment;
  const problem = !username || !password ? "ADMIN_USERNAME and ADMIN_PASSWORD are not set." : passwordProblem(password, [username]);
  if (problem) return { created: false, message: `There is no admin account yet. ${problem} Set both in the file .env, then start again.` };
  const id = await repository.addAccount({ role: "admin", name: username, username, passwordHash: await hashPassword(password), authenticatorRequired: false });
  if (id) await recordActivity("account created", { by: id, detail: "first admin" });
  return { created: id !== undefined, message: "The first admin account was created. You can now remove ADMIN_PASSWORD from .env." };
}

/** For a forgotten password. Run on the computer itself, so it needs no proof other than access to it. */
export async function resetFirstAdmin(password: string): Promise<string> {
  const admin = await repository.findFirstAdmin();
  if (!admin) throw new Error("There is no admin account yet. Set ADMIN_USERNAME and ADMIN_PASSWORD in .env and start JobPilot.");
  const problem = passwordProblem(password, [admin.username, admin.name]);
  if (problem) throw new Error(problem);
  await repository.writePassword(admin.id, await hashPassword(password));
  await repository.removeAuthenticator(admin.id);
  await repository.writeState(admin.id, "active");
  await endSessions(admin.id);
  await recordActivity("access reset", { by: admin.id, detail: "on the computer itself" });
  return admin.username ?? admin.email ?? admin.name;
}
