import type { Browser } from "playwright-core";
import { log } from "../../tracing/logger.ts";
import { launchChrome } from "./chrome.ts";
import { withLimit } from "./time-limit.ts";

/** Starting it again for every piece of work would make the user wait, but it uses a lot of memory. */
const CLOSE_AFTER_MS = 30_000;
const CLOSE_TIMEOUT_MS = 15_000;

/** Chrome itself does not start. Nothing that needs it can work. */
export class ChromeError extends Error {}

let running: Promise<Browser> | undefined;
let users = 0;
let closing: ReturnType<typeof setTimeout> | undefined;

/** Lends the one Chrome of this program, started when first needed and again if it stopped. Each form gets its own session in it. */
export async function withChrome<T>(task: (browser: Browser) => Promise<T>): Promise<T> {
  users++;
  clearTimeout(closing);
  try {
    return await task(await sharedChrome());
  } finally {
    users--;
    if (!users) {
      closing = setTimeout(() => void closeChrome(), CLOSE_AFTER_MS);
      closing.unref();
    }
  }
}

async function sharedChrome(): Promise<Browser> {
  const browser = await (running ??= launchChrome().catch((error: Error) => {
    running = undefined;
    throw new ChromeError(`Chrome could not be started: ${error.message}`, { cause: error });
  }));
  if (browser.isConnected()) return browser;
  running = undefined;
  return sharedChrome();
}

export async function closeChrome() {
  clearTimeout(closing);
  const browser = running;
  running = undefined;
  const open = await browser?.catch(() => undefined);
  if (open) await withLimit(CLOSE_TIMEOUT_MS, "close", open.close()).catch((error) => log.warn("Chrome did not close", {}, error));
}
