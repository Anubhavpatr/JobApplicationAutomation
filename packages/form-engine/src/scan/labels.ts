import { clean } from "../page/text.ts";

/** The element around one question, for each platform. */
export const QUESTION = [
  ".ashby-application-form-field-entry", "fieldset.ashby-application-form-input-radio-group", "fieldset.ashby-application-form-input-checkbox-group",
  ".application-question", ".file-upload", ".select__container", ".input-wrapper", ".text-input-wrapper", "fieldset",
].join(",");
const TITLES = [".ashby-application-form-question-title", ".application-label .text", ".application-label", "legend", ".upload-label", ".label"];
const HELP = ".ashby-application-form-question-description, .question-description, .application-additional";
const LONGEST_HELP = 600;
const LONGEST_LEAD_IN = 300;

export interface Title { text: string; element: Element | null }

/** A label's own words, without those of the controls, options and help inside it. */
export function labelText(label: Element): string {
  const copy = label.cloneNode(true) as Element;
  copy.querySelectorAll("select, option, button, input, textarea, svg, ul, .application-field, .visually-hidden").forEach((part) => part.remove());
  return clean(copy.textContent);
}

export function titleOf(question: Element | null): Title {
  if (!question) return { text: "", element: null };
  const [id] = (question.getAttribute("aria-labelledby") ?? "").split(/\s+/);
  const named = id ? document.getElementById(id) : null;
  for (const element of [named, ...TITLES.map((selector) => question.querySelector(selector))]) {
    const text = element && labelText(element);
    if (text) return { text, element };
  }
  return { text: "", element: null };
}

export function helpOf(question: Element | null): string {
  const around = question?.closest(".field-wrapper") ?? question;
  return clean((around?.querySelector<HTMLElement>(HELP))?.innerText).slice(0, LONGEST_HELP);
}

export function optionText(input: HTMLInputElement): string {
  return (input.labels?.[0] && labelText(input.labels[0])) || clean(input.getAttribute("aria-label")) || clean(input.value === "on" ? "" : input.value);
}

/** Ashby puts a consent choice inside the phone question. Its label then belongs to the phone number, not to the choice. */
export function belongsToAnotherControl(title: Title, group: Element[]): boolean {
  const target = title.element instanceof HTMLLabelElement && title.element.htmlFor ? document.getElementById(title.element.htmlFor) : null;
  return target !== null && !group.includes(target);
}

/** The words that introduce a group of options that has no label of its own. */
export function leadIn(group: HTMLInputElement[], question: Element): string {
  for (let around = group[0].parentElement; around && around !== question; around = around.parentElement) {
    if (!group.every((input) => around!.contains(input))) continue;
    const copy = around.cloneNode(true) as Element;
    copy.querySelectorAll("label").forEach((label) => label.remove());
    const text = clean(copy.textContent);
    if (text) return text.slice(0, LONGEST_LEAD_IN);
  }
  return "";
}

const endsWithMark = (element: Element) => /[✱*]\s*$/.test((element.textContent ?? "").trim());

export function isRequired(controls: Element[], question: Element | null, title: Element | null): boolean {
  if (controls.some((control) => (control as HTMLInputElement).required || control.getAttribute("aria-required") === "true")) return true;
  if (question?.getAttribute("aria-required") === "true") return true;
  return title !== null && (endsWithMark(title) || /required/i.test(title.className) || title.querySelector(".required") !== null);
}
