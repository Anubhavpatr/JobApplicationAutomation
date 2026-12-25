import { clean } from "../page/text.ts";
import { setValue } from "./set-value.ts";
import type { Widget } from "./widget.ts";

const digits = (text: string) => text.replace(/\D/g, "");
const PHONE = /^[+\d\s().-]{7,}$/;

export const text: Widget = {
  fill({ controls: [input] }, [value = ""]) {
    input.focus();
    setValue(input, value);
    input.blur();
  },
  read: ({ controls: [input] }) => [(input as HTMLInputElement).value],
  accepts([wanted = ""], [actual]) {
    if (clean(wanted) === clean(actual)) return true;
    // Phone boxes often add spaces, or move the country code elsewhere.
    return PHONE.test(wanted) && digits(actual).length > 6 && digits(wanted).endsWith(digits(actual).replace(/^0/, ""));
  },
};
