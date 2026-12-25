import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
if (existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));

export const config = {
  port: Number(process.env.PORT || 4100),
  databaseUrl: process.env.DATABASE_URL || "postgres://jobpilot:jobpilot@127.0.0.1:5544/jobpilot",
  qdrantUrl: process.env.QDRANT_URL || "http://127.0.0.1:6533",
  dataDir: process.env.DATA_DIR || path.join(ROOT, "data"),
};
export const dataPath = (...p: string[]) => path.join(config.dataDir, ...p);
for (const d of ["resumes", "shots", "models"]) mkdirSync(dataPath(d), { recursive: true });

// API keys are encrypted with a key that lives outside the database, so a database dump alone is useless.
function masterKey() {
  const f = dataPath("secret.key");
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  return Buffer.from(readFileSync(f, "utf8").trim(), "hex");
}
export function encrypt(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", masterKey(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function decrypt(blob: string) {
  const b = Buffer.from(blob, "base64");
  const d = createDecipheriv("aes-256-gcm", masterKey(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
