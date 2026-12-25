import { z } from "zod";

/**
 * Remembers in which tab the user pressed Submit, and for which application. Only there does a confirmation count, so
 * a thank-you page opened by itself changes nothing. Chrome keeps this until it closes, even if it stops this script.
 */
const PressedSchema = z.object({ application: z.number(), at: z.number() });
const VALID_FOR_MS = 30 * 60_000; // solving a CAPTCHA or waiting for an emailed code takes time

const nameOf = (tab: number) => `pressed-${tab}`;

export const rememberPressed = (tab: number, application: number) => chrome.storage.session.set({ [nameOf(tab)]: { application, at: Date.now() } });
export const forgetPressed = (tab: number) => chrome.storage.session.remove(nameOf(tab));

export async function readPressed(tab: number): Promise<number | undefined> {
  const found = PressedSchema.safeParse((await chrome.storage.session.get(nameOf(tab)))[nameOf(tab)]);
  return found.success && Date.now() - found.data.at < VALID_FOR_MS ? found.data.application : undefined;
}
