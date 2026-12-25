import type { Browser } from "playwright-core";
import { launchChrome } from "./chrome.ts";

let running: Promise<Browser> | undefined;

/** One Chrome for all workers, started when first needed and again if it stopped. Each form gets its own session in it. */
export async function sharedChrome(): Promise<Browser> {
  const browser = await (running ??= launchChrome().catch((error) => { running = undefined; throw error; }));
  if (browser.isConnected()) return browser;
  running = undefined;
  return sharedChrome();
}

export async function closeChrome() {
  const browser = running;
  running = undefined;
  await (await browser?.catch(() => undefined))?.close();
}
