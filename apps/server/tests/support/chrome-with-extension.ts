import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { vi } from "vitest";
import { buildExtension } from "../../../extension/build/build-extension.ts";

/** A separate Chrome with the real extension, built for the test backend and the local test forms only. */
export async function openChromeWithExtension(backend: string, forms: string) {
  const folder = await mkdtemp(path.join(tmpdir(), "jobpilot-extension-"));
  const outDir = path.join(folder, "extension");
  // Vitest sets this to "test", and then Vite would mix React's development code into the extension.
  vi.stubEnv("NODE_ENV", "production");
  await buildExtension({ outDir, backend, sites: [`${forms}/*`] }).finally(() => vi.unstubAllEnvs());
  const context = await chromium.launchPersistentContext(path.join(folder, "profile"), {
    channel: "chrome", chromiumSandbox: process.platform !== "linux", viewport: { width: 1100, height: 900 },
    // Installed Chrome takes extensions only through this connection, not from its command line.
    args: ["--enable-unsafe-extension-debugging"], ignoreDefaultArgs: ["--disable-extensions"],
  });
  const devtools = await context.browser()!.newBrowserCDPSession();
  const { id } = await devtools.send("Extensions.loadUnpacked" as never, { path: outDir } as never) as { id: string };
  return { context, id, close: async () => { await context.close(); await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } };
}
