import { isVisible } from "../page/elements.ts";
import { clean } from "../page/text.ts";
import { findSubmitButton } from "./submit-button.ts";

const THANKS = /thank(s| you) for (applying|your (application|interest|submission))|application (has been |was )?(successfully )?(received|submitted)|(we've|we have) received your application/gi;

let button: HTMLElement | undefined;
let controls: Element[] = [];

export const pageText = () => clean(document.body.innerText).replace(/’/g, "'");
const thanksIn = (text: string) => (text.match(THANKS) ?? []).map((words) => words.toLowerCase());

/**
 * Remembers the form just before Submit is pressed, and gives the thanks that the page already shows. A job advert can
 * thank people too, so only thanks that were not there before are proof.
 */
export function rememberForm(): string[] {
  button = findSubmitButton();
  controls = [...(button?.closest("form")?.elements ?? document.querySelectorAll("input, select, textarea"))].filter(isVisible);
  return thanksIn(pageText());
}

/** Whether the form is still shown. Its button may read "Submitting…" by now, or be replaced while the site is busy. */
export function isFormShown(): boolean {
  if (findSubmitButton() || (button && isVisible(button))) return true;
  return controls.length > 0 && controls.filter(isVisible).length * 2 >= controls.length;
}

export function findNewThanks(text: string, earlier: string[]): string | undefined {
  const count = (list: string[], words: string) => list.filter((other) => other === words).length;
  const now = thanksIn(text);
  return now.find((words) => count(now, words) > count(earlier, words));
}
