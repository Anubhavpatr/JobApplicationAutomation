import { clean, sameText } from "../page/text.ts";
import type { Widget } from "./widget.ts";

const isPressed = (button: Element) => button.getAttribute("aria-pressed") === "true";

/** Ashby's Yes and No buttons. Pressing a chosen one again would clear it. */
export const buttons: Widget = {
  fill({ controls }, [value = ""]) {
    const wanted = controls.find((button) => sameText(button.textContent ?? "", value));
    if (wanted && !isPressed(wanted)) wanted.click();
  },
  read: ({ controls }) => controls.filter(isPressed).map((button) => clean(button.textContent)),
};
