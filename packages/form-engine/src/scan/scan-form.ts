import type { FieldKind, FormField } from "@jobpilot/contracts";
import { isVisible } from "../page/elements.ts";
import { clean, sameText } from "../page/text.ts";
import { belongsToAnotherControl, helpOf, isRequired, labelText, leadIn, optionText, QUESTION, titleOf, type Title } from "./labels.ts";

/** A field together with the elements that make it up. */
export interface FoundField { field: FormField; controls: HTMLElement[]; question: Element | null }

const IGNORED = [
  "[name='g-recaptcha-response']", "[name='h-captcha-response']", "[name='cf-turnstile-response']", ".iti__search-input", "[class*='requiredInput']",
  ".ashby-application-form-autofill-input-root *", ".cc-window *", "[id*='cookie'] *", "[class*='autofill-uploader'] *",
].join(",");
const NOT_FIELDS = ["hidden", "submit", "button", "reset", "image", "search"];
const LONGEST_KEY = 160;

interface Found { kind: FieldKind; label: string; controls: HTMLElement[]; question: Element | null; title: Element | null; options?: string[]; multiple?: boolean }

/** Finds every field on the page, in order. Options of lists that must be opened first are left empty. */
export function scanForm(): FoundField[] {
  const found: FoundField[] = [];
  const seen = new Set<Element>();
  const timesUsed = new Map<string, number>();
  for (const control of document.querySelectorAll<HTMLElement>("input, textarea, select")) {
    if (seen.has(control) || control.matches(IGNORED) || NOT_FIELDS.includes((control as HTMLInputElement).type)) continue;
    const result = identify(control);
    if (!result) continue;
    result.controls.concat(control).forEach((part) => seen.add(part));
    const label = result.label || clean(control.getAttribute("placeholder")) || "Unlabelled field";
    const name = label.toLowerCase().slice(0, LONGEST_KEY);
    const count = (timesUsed.get(name) ?? 0) + 1;
    timesUsed.set(name, count);
    const { maxLength } = control as HTMLInputElement;
    found.push({
      controls: result.controls, question: result.question,
      field: {
        key: count > 1 ? `${name}#${count}` : name, label, help: helpOf(result.question), kind: result.kind,
        required: isRequired(result.controls, result.question, result.title), options: result.options ?? [], multiple: result.multiple ?? false,
        ...(maxLength > 0 ? { maxLength } : {}),
      },
    });
  }
  return found;
}

function identify(control: HTMLElement): Found | undefined {
  const question = control.closest(QUESTION);
  const title = titleOf(question);
  const type = control instanceof HTMLInputElement ? control.type : "";
  if (type === "file") return identifyFile(control, question, title);
  if (type === "radio" || type === "checkbox") return isVisible(question ?? control.parentElement ?? control) ? identifyChoice(control as HTMLInputElement, question, title) : undefined;
  if (!isVisible(control)) return undefined;

  const own = (control as HTMLInputElement).labels?.[0];
  const ariaLabel = document.getElementById(control.getAttribute("aria-labelledby")?.split(/\s+/)[0] ?? "");
  const label = (own && labelText(own)) || (ariaLabel && labelText(ariaLabel)) || title.text || clean(control.getAttribute("aria-label"));
  const base = { label, controls: [control], question, title: own ?? title.element };
  if (control instanceof HTMLSelectElement) {
    const options = [...control.options].filter((option) => option.value && !option.disabled).map((option) => clean(option.textContent));
    return { ...base, kind: "select", options, multiple: control.multiple, label: title.text || label, title: title.element ?? base.title };
  }
  if (control.getAttribute("role") === "combobox" || control.matches(".location-input")) {
    return { ...base, kind: "combobox", multiple: control.closest(".select__control")?.querySelector(".select__value-container--is-multi") != null };
  }
  return { ...base, kind: control instanceof HTMLTextAreaElement ? "textarea" : "text" };
}

function identifyFile(control: HTMLElement, question: Element | null, title: Title): Found | undefined {
  const hint = `${title.text} ${control.id} ${(control as HTMLInputElement).name}`;
  const kind = /cover/i.test(hint) ? "cover_letter" : /resume|résumé|\bcv\b/i.test(hint) ? "resume" : "file";
  if (kind === "file" && !title.text) return undefined; // the platforms' own "fill in from resume" helpers
  return { kind, label: title.text || "Attachment", controls: [control], question, title: title.element };
}

function identifyChoice(control: HTMLInputElement, question: Element | null, title: Title): Found {
  // Ashby shows Yes and No as buttons and keeps the choice in a hidden checkbox.
  const buttons = control.type === "checkbox" && question?.matches(".ashby-application-form-field-entry") ? [...question.querySelectorAll<HTMLElement>("[class*='yesno'] button")] : [];
  if (buttons.length >= 2) return { kind: "buttons", label: title.text, controls: buttons, question, title: title.element, options: buttons.map((button) => clean(button.textContent)) };

  const sameType = (root: ParentNode) => [...root.querySelectorAll<HTMLInputElement>(`input[type=${control.type}]`)];
  const named = control.name ? sameType(document).filter((input) => input.name === control.name) : [];
  const group = named.length > 1 || !question ? (named.length ? named : [control]) : sameType(question);
  const nested = question !== null && belongsToAnotherControl(title, group);
  const label = nested ? [title.text, leadIn(group, question)].filter(Boolean).join(": ") : title.text;
  const base = { controls: group, question, title: nested ? null : title.element };
  if (control.type === "radio") return { ...base, kind: "radio", label, options: group.map(optionText) };
  if (group.length > 1) return { ...base, kind: "checkboxes", label, options: group.map(optionText), multiple: true };
  const option = optionText(control);
  return { ...base, kind: "checkbox", label: label && option && !sameText(label, option) ? `${label}: ${option}` : option || label, options: ["Yes", "No"] };
}
