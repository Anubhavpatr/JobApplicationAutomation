import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";
import { chromium, type Browser } from "playwright-core";
import { environment } from "../../config/environment.ts";
import { log } from "../../tracing/logger.ts";

const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
/** Chrome's own protection against harmful pages. Linux containers do not allow it, and there the container takes that role. */
const chromiumSandbox = process.platform !== "linux";

/** Uses the installed Chrome. If there is none, a browser is downloaded once. */
export async function launchChrome(): Promise<Browser> {
  if (environment.chromePath) return chromium.launch({ executablePath: environment.chromePath, chromiumSandbox });
  try {
    return await chromium.launch({ channel: "chrome", chromiumSandbox });
  } catch (error) {
    if (!/not found|is not installed|install chrome/i.test((error as Error).message)) throw error;
  }
  if (!existsSync(chromium.executablePath())) {
    log.info("Chrome is not installed, so a browser is being downloaded. This happens once");
    const cli = path.join(path.dirname(createRequire(import.meta.url).resolve("playwright-core/package.json")), "cli.js");
    await promisify(execFile)(process.execPath, [cli, "install", "chromium"], { timeout: DOWNLOAD_TIMEOUT_MS });
  }
  return chromium.launch({ chromiumSandbox });
}
