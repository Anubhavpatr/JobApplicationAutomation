import type { PageOutcome } from "@jobpilot/contracts";
import { isVisible } from "../page/elements.ts";
import { clean } from "../page/text.ts";
import { findSubmitButton } from "./submit-button.ts";

const THANKS = /thank(s| you) for (applying|your (application|interest|submission))|application (has been |was )?(successfully )?(received|submitted)|(we've|we have) received your application/i;
const CONFIRMATION_ADDRESS = /\/(thanks|confirmation)\/?$/;
const EMAILED_CODE = /(sent|emailed)[^.]{0,80}(security|verification) code|(security|verification) code[^.]{0,80}(sent|emailed|your email)|enter the (security|verification) code/i;
const LONGEST_ERROR = 300;

export const isConfirmationPage = () => CONFIRMATION_ADDRESS.test(location.pathname);

/**
 * What the page shows after Submit was pressed. "confirmed" needs clear proof, since it is recorded as a sent
 * application. Text alone is not enough while the form is still there: a job advert can thank people for applying.
 */
export function readOutcome(): PageOutcome {
  const text = clean(document.body.innerText).replace(/’/g, "'");
  const thanks = THANKS.exec(text)?.[0];
  const formGone = !findSubmitButton();
  if (formGone && (thanks || isConfirmationPage())) return { state: "confirmed", detail: thanks ?? location.pathname };
  if (showsCaptcha()) return { state: "captcha", detail: "The site is asking for a CAPTCHA." };
  if (EMAILED_CODE.test(text)) return { state: "code", detail: "The site sent a code to your email." };
  const errors = [...document.querySelectorAll<HTMLElement>("[role=alert], [class*='error' i]")]
    .filter(isVisible).map((element) => clean(element.innerText)).filter((message) => message && message.length <= LONGEST_ERROR);
  if (errors.length) return { state: "errors", detail: [...new Set(errors)].slice(0, 5).join("; ") };
  return { state: "form", detail: "" };
}

/** Invisible CAPTCHAs are on every page. Only one that waits for the user counts. */
function showsCaptcha(): boolean {
  const puzzle = [...document.querySelectorAll("iframe")].some((frame) => {
    const { width, height, top } = frame.getBoundingClientRect();
    return /hcaptcha|recaptcha|arkose|funcaptcha/i.test(`${frame.src} ${frame.title}`) && width > 200 && height > 200 && top > -100 && isVisible(frame);
  });
  const turnstile = document.querySelector<HTMLInputElement>("[name='cf-turnstile-response']");
  return puzzle || (turnstile !== null && !turnstile.value && (turnstile.parentElement?.getBoundingClientRect().height ?? 0) > 50);
}
