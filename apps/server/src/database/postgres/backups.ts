import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { environment } from "../../config/environment.ts";

export const BACKUP_FOLDER = path.join(environment.dataFolder, "backups");
const ENDING = ".dump";
export const backupName = (at: Date) => `jobpilot-${at.toISOString().slice(0, 19).replaceAll(":", "-")}${ENDING}`;

/** When the newest complete copy of the database was made, if there is one. */
export async function newestBackup(): Promise<Date | undefined> {
  const names = (await readdir(BACKUP_FOLDER).catch(() => [])).filter((name) => name.endsWith(ENDING));
  const files = await Promise.all(names.map((name) => stat(path.join(BACKUP_FOLDER, name))));
  return files.filter(({ size }) => size > 0).map(({ mtime }) => mtime).sort((a, b) => b.getTime() - a.getTime())[0];
}
