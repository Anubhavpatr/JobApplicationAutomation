import { fileURLToPath } from "node:url";
import type { FilledForm, FillInstruction, FormField, PageOutcome, PreparedForm } from "@jobpilot/contracts";
import type * as engine from "@jobpilot/form-engine";
import { build } from "esbuild";
import type { Browser, Page } from "playwright-core";
import { closeChrome, withChrome } from "./shared-chrome.ts";
import { withLimit } from "./time-limit.ts";
import { callService } from "../../tracing/call-service.ts";

const OPEN_TIMEOUT_MS = 45_000;
const ACTION_TIMEOUT_MS = 20_000;
/** Filling a long form takes a while, because each choice is made as a person would. */
const ENGINE_TIMEOUT_MS = 3 * 60_000;
const CLOSE_TIMEOUT_MS = 15_000;

declare global { var jobPilotForm: typeof engine }

let bundle: Promise<string> | undefined;
/** The form engine as one script that can run inside a page. */
function engineScript(): Promise<string> {
  bundle ??= build({
    entryPoints: [fileURLToPath(import.meta.resolve("@jobpilot/form-engine"))], bundle: true, write: false, format: "iife", globalName: "jobPilotForm", target: "chrome120",
    footer: { js: "globalThis.jobPilotForm = jobPilotForm;" }, // pages run added scripts inside a function
  }).then(({ outputFiles }) => outputFiles[0].text).catch((error) => { bundle = undefined; throw error; });
  return bundle;
}

export interface FormPage {
  page: Page;
  read(): Promise<FormField[]>;
  fill(instructions: FillInstruction[]): Promise<FilledForm>;
  /** Fills in everything that was approved, over several rounds if questions appear. */
  fillPrepared(prepared: PreparedForm): Promise<engine.FilledPreparedForm>;
  outcome(): Promise<PageOutcome>;
  /** Why the browser would refuse to send the form as it is. Empty if it would not. */
  findSubmitProblems(): Promise<string[]>;
  /** Sends the form. Only for an application the user approved, after recording that Submit is pressed. */
  submit(): Promise<void>;
  screenshot(): Promise<Buffer>;
  close(): Promise<void>;
}

/** Opens a form in the shared Chrome for one task, and closes it afterwards. */
export const withForm = <T>(url: string, task: (form: FormPage) => Promise<T>): Promise<T> => withChrome(async (browser) => {
  const form = await openForm(browser, url);
  try { return await task(form); } finally { await form.close(); }
});

/** Opens an application form in its own session, so parallel workers cannot affect each other. */
export async function openForm(browser: Browser, url: string): Promise<FormPage> {
  const context = await withLimit(ACTION_TIMEOUT_MS * 2, "open session", browser.newContext({ viewport: { width: 1100, height: 900 } }));
  // If it cannot be closed, Chrome itself hangs. The next form then gets a new one.
  const close = () => withLimit(CLOSE_TIMEOUT_MS, "close session", context.close()).catch(() => closeChrome());
  try {
    context.setDefaultTimeout(ACTION_TIMEOUT_MS);
    // Added to every page, so it is also there on the page that follows Submit.
    await context.addInitScript({ content: await engineScript() });
    const page = await withLimit(ACTION_TIMEOUT_MS * 2, "open page", context.newPage());
    await callService({ service: "form page", operation: "open", timeoutMs: OPEN_TIMEOUT_MS + 5_000 }, () => page.goto(url, { timeout: OPEN_TIMEOUT_MS, waitUntil: "domcontentloaded" }));
    let earlierThanks: string[] = []; // kept here, because Submit can lead to another page
    const answer = <T>(what: string, task: Promise<T>) => withLimit(ENGINE_TIMEOUT_MS, what, task);
    return {
      page,
      read: () => answer("read", page.evaluate(() => jobPilotForm.readForm())),
      fill: (instructions) => answer("fill", page.evaluate((list) => jobPilotForm.fillForm(list), instructions)),
      fillPrepared: (prepared) => answer("fillPrepared", page.evaluate((approved) => jobPilotForm.fillPrepared(approved), prepared)),
      outcome: () => answer("outcome", page.evaluate((earlier) => jobPilotForm.readOutcome(earlier), earlierThanks)),
      findSubmitProblems: () => answer("findSubmitProblems", page.evaluate(() => jobPilotForm.findSubmitProblems())),
      submit: async () => {
        earlierThanks = await answer("submit", page.evaluate(() => jobPilotForm.rememberForm()));
        await answer("submit", page.evaluate(() => { jobPilotForm.findSubmitButton()!.click(); }));
      },
      screenshot: () => page.screenshot({ fullPage: true, type: "jpeg", quality: 70 }),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
