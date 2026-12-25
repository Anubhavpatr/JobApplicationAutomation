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

/** The browser silently refuses to send a form with invalid fields, which would look like an unclear result. */
export function findSubmitProblems(): string[] {
  const button = findSubmitButton();
  if (!button) return ["The form has no Submit button that JobPilot recognises."];
  if ((button as HTMLButtonElement).disabled || button.getAttribute("aria-disabled") === "true") return ["The form's Submit button is switched off."];
  const form = button.closest("form");
  if (!form || form.noValidate) return [];
  return [...form.elements].flatMap((element) => {
    const control = element as HTMLInputElement;
    return control.willValidate && !control.validity.valid ? [`The form does not accept "${clean(control.labels?.[0]?.textContent) || control.getAttribute("aria-label") || control.name || "a field"}".`] : [];
  });
}
