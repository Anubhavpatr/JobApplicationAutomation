import { clean, sameText } from "../page/text.ts";
import type { Widget } from "./widget.ts";

export const select: Widget = {
  fill({ controls: [control] }, values) {
    for (const option of (control as HTMLSelectElement).options) option.selected = values.some((value) => sameText(value, option.textContent ?? ""));
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
  },
  read: ({ controls: [control] }) => [...(control as HTMLSelectElement).selectedOptions].filter((option) => option.value).map((option) => clean(option.textContent)),
};
