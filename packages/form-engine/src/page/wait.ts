import { findSubmitButton } from "../outcome/submit-button.ts";

const FORM_TIMEOUT_MS = 15_000;
const SETTLE_MS = 300;

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitFor<T>(find: () => T | null | undefined | false, timeout: number): Promise<T | undefined> {
  const end = Date.now() + timeout;
  for (;;) {
    const found = find();
    if (found) return found;
    if (Date.now() > end) return undefined;
    await pause(40);
  }
}

/** The platforms draw their forms with scripts, so the page is loaded before the form is there. */
export async function waitForForm() {
  if (!(await waitFor(() => document.querySelector("input[type=file]") ?? findSubmitButton(), FORM_TIMEOUT_MS))) throw new Error("No application form was found on this page.");
  await pause(SETTLE_MS);
}
