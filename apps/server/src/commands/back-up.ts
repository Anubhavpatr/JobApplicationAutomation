import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { environment } from "../config/environment.ts";
import { BACKUP_FOLDER, backupName } from "../database/postgres/backups.ts";

// Saves a copy of the database in data/backups/. Run with "npm run backup", while Docker is running.
const target = path.join(BACKUP_FOLDER, backupName(new Date()));
const unfinished = `${target}.part`;
const { username, pathname } = new URL(environment.databaseUrl);
await mkdir(BACKUP_FOLDER, { recursive: true });
const dump = spawn("docker", ["compose", "exec", "-T", "postgres", "pg_dump", "-Fc", "-U", username, pathname.slice(1)], { stdio: ["ignore", "pipe", "inherit"], cwd: environment.projectRoot });
const ended = new Promise<number | null>((resolve, reject) => { dump.on("error", reject); dump.on("close", resolve); });
try {
  await pipeline(dump.stdout, createWriteStream(unfinished, { mode: 0o600 }));
  if ((await ended) !== 0 || (await stat(unfinished)).size === 0) throw new Error("The copy is not complete.");
  await rename(unfinished, target);
  console.log(`Saved ${target}\nThe API keys in it can only be read together with data/secret.key, so keep a copy of that file as well.`);
} catch (error) {
  await rm(unfinished, { force: true });
  console.error("The backup failed. Check that Docker is running.", (error as Error).message);
  process.exitCode = 1;
}
