import type { Browser } from "playwright-core";

const TIMEOUT_MS = 30_000;

/** Turns HTML into a PDF with selectable text. The page has no scripts and no network, since its text can come from an AI. */
export async function printPdf(browser: Browser, html: string): Promise<Buffer> {
  const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
  try {
    const page = await context.newPage();
    await page.setContent(html, { timeout: TIMEOUT_MS });
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
  } finally {
    await context.close();
  }
}
