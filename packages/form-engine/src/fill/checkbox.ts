import type { Widget } from "./widget.ts";

/** A single checkbox, answered with Yes or No. */
export const checkbox: Widget = {
  fill({ controls: [input] }, [value = "No"]) {
    if ((input as HTMLInputElement).checked !== /^yes$/i.test(value)) input.click();
  },
  read: ({ controls: [input] }) => [(input as HTMLInputElement).checked ? "Yes" : "No"],
};
