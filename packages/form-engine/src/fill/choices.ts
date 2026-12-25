import { sameText } from "../page/text.ts";
import { optionText } from "../scan/labels.ts";
import type { Widget } from "./widget.ts";

/** A group of radio buttons or checkboxes. */
export const choices: Widget = {
  fill({ controls }, values) {
    for (const input of controls as HTMLInputElement[]) {
      const wanted = values.some((value) => sameText(value, optionText(input)));
      if (wanted !== input.checked && (wanted || input.type === "checkbox")) input.click();
    }
  },
  read: ({ controls }) => (controls as HTMLInputElement[]).filter((input) => input.checked).map(optionText),
};
