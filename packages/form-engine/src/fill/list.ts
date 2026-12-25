import { isVisible } from "../page/elements.ts";
import { waitFor } from "../page/wait.ts";
import { QUESTION } from "../scan/labels.ts";

const OPEN_TIMEOUT_MS = 900;
const SEARCH_ONLY_TIMEOUT_MS = 120;
const CLOSE_TIMEOUT_MS = 900;
const ATTEMPTS = 2;

/** The options of an open list, which each platform puts in a different place. */
export function shownOptions(input: HTMLElement): HTMLElement[] {
  const id = input.getAttribute("aria-controls") || input.getAttribute("aria-owns");
  const list = id ? document.getElementById(id) : null;
  if (list) return [...list.querySelectorAll<HTMLElement>("[role=option]")];
  const question = input.closest(".select__container, .application-question") ?? input.closest(QUESTION);
  const near = question ? [...question.querySelectorAll<HTMLElement>("[role=option], .select__option, .dropdown-results > *")].filter(isVisible) : [];
  if (near.length) return near;
  // Some lists are drawn at the end of the page. One inside another question is that question's list, not ours.
  return [...document.querySelectorAll<HTMLElement>("[role=listbox] [role=option]")].filter((option) => isVisible(option) && !option.closest(QUESTION));
}

const mouse = (element: Element, type: string) => element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, view: window }));

/** The whole sequence, because the forms differ in which part they act on. Greenhouse opens its lists on mouseup. */
function click(element: Element) {
  for (const type of ["mousedown", "mouseup", "click"]) mouse(element, type);
}

/** Lists that showed nothing when opened, such as place searches. Waiting for them again would only cost time. */
const searchOnly = new WeakSet<HTMLElement>();

export async function openList(input: HTMLElement): Promise<HTMLElement[]> {
  input.focus();
  const known = searchOnly.has(input);
  for (let attempt = 0; attempt < (known ? 1 : ATTEMPTS); attempt++) {
    // Clicking a list that is open but empty, such as a place search, would close it.
    if (!shownOptions(input).length && !isExpanded(input)) click(input.closest(".select__control") ?? input);
    const options = await waitFor(() => { const shown = shownOptions(input); return shown.length > 0 && shown; }, known ? SEARCH_ONLY_TIMEOUT_MS : OPEN_TIMEOUT_MS);
    if (options) return options;
  }
  searchOnly.add(input);
  return [];
}

const isExpanded = (input: HTMLElement) => input.getAttribute("aria-expanded") === "true";

export const choose = (option: HTMLElement) => click(option);

/** Waits until the list is gone, so that the next question cannot be confused with this one. */
export async function closeList(input: HTMLElement) {
  for (const type of ["keydown", "keyup"]) input.dispatchEvent(new KeyboardEvent(type, { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  input.blur();
  await waitFor(() => !isExpanded(input) && !shownOptions(input).length, CLOSE_TIMEOUT_MS);
}
