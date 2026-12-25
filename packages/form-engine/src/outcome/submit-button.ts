import { isVisible } from "../page/elements.ts";
import { clean } from "../page/text.ts";

const WORDS = /^(submit( your| my)?( job)?( application)?|apply|apply now|send application)$/i;

export function findSubmitButton(): HTMLElement | undefined {
  // Buttons named "Apply" also lead to the form, so outside a form only the full words count.
  return [...document.querySelectorAll<HTMLElement>("button, input[type=submit]")].filter(isVisible).find((button) => {
    const words = clean(button.textContent || (button as HTMLInputElement).value);
    return WORDS.test(words) && (/submit|send/i.test(words) || button.closest("form") !== null);
  });
}
