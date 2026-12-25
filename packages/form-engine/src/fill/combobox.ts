import { pause, waitFor } from "../page/wait.ts";
import { clean, sameText } from "../page/text.ts";
import { choose, closeList, openList, shownOptions } from "./list.ts";
import { setValue } from "./set-value.ts";
import type { Widget } from "./widget.ts";

const SEARCH_TIMEOUT_MS = 4_000;
const REDRAW_MS = 80;

const partsOf = (text: string) => clean(text).toLowerCase().split(",").map((part) => part.trim()).filter(Boolean);
/** "Melbourne, Australia" fits "Melbourne, Victoria, Australia" but not "Melbourne, Florida, United States". */
const fits = (option: string, wanted: string) => {
  const offered = partsOf(option);
  const [first, ...rest] = partsOf(wanted);
  return first !== undefined && offered[0] === first && rest.every((part) => offered.includes(part));
};

/** Lists that open on a click, and lists that search while typing, such as places and schools. */
export const combobox: Widget = {
  async fill({ controls: [input], field }, values) {
    const chosen = readChosen(input);
    for (const value of values) {
      if (chosen.some((text) => sameText(text, value))) continue;
      const option = (await openList(input)).find((shown) => sameText(shown.textContent ?? "", value)) ?? (await search(input, value));
      if (option) choose(option);
      await pause(REDRAW_MS);
      if (!field.multiple) break;
    }
    await closeList(input);
  },
  read: ({ controls: [input] }) => readChosen(input),
  accepts: (wanted, actual) => wanted.length === actual.length && wanted.every((value) => actual.some((text) => sameText(text, value) || fits(text, value))),
};

/** Searches for the first part, such as the city, since many searches do not understand the rest. The choice must fit all of it. */
async function search(input: HTMLElement, value: string): Promise<HTMLElement | undefined> {
  for (const typed of new Set([value.split(",")[0].trim(), value])) {
    setValue(input, typed);
    const match = await waitFor(() => {
      const options = shownOptions(input);
      return options.find((option) => sameText(option.textContent ?? "", value)) ?? options.find((option) => fits(option.textContent ?? "", value));
    }, SEARCH_TIMEOUT_MS);
    if (match) return match;
  }
  setValue(input, ""); // text without a choice would look answered but not be sent
  return undefined;
}

function readChosen(input: HTMLElement): string[] {
  const box = input.closest(".select__control");
  if (box) return [...box.querySelectorAll(".select__single-value, .select__multi-value__label")].map((chosen) => clean(chosen.textContent));
  const text = clean((input as HTMLInputElement).value);
  return text ? [text] : [];
}
