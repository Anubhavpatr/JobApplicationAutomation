import { AiError } from "../../integrations/ai/ai-provider.ts";
import type { CheckedInput } from "./check-input.ts";
import { withoutHidden } from "./check-input.ts";

interface Allowed extends Pick<CheckedInput, "system" | "code"> { /** The user's own words, and texts that may be copied. Links and code found in them are fine. */ known: string }

const KEYS = /\bsk-[\w-]{16,}|\bgsk_\w{16,}|\bAIza[\w-]{30,}|\b(?:sk|rk|pk)_(?:live|test)_\w{10,}|\bwhsec_\w{10,}|\bgh[pousr]_\w{20,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const LINK = /\b(?:https?:\/\/|www\.)[^\s"'<>()[\]]+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|co|info|xyz|link|app|dev|ru|cn)\/[^\s"'<>()[\]]+/gi;
const CODE = /```|<\/?(?:script|iframe|img|svg|style|object|embed|form|a|div)\b|\bjavascript:|\bdata:text\/html|\bon(?:error|load|click)\s*=/gi;
const RUN_OF_WORDS = 12;

/** Refuses a reply that holds something it never should. Such text could come from an order hidden in an advert. */
export function checkOutput(reply: unknown, { system, code, known }: Allowed): void {
  const text = textsOf(reply).map(withoutHidden).join("\n");
  const familiar = known.toLowerCase();
  const isNew = (found: string) => !familiar.includes(found.toLowerCase().replace(/[.,;:!?/]+$/, ""));
  const refuse = (what: string) => { throw new AiError(`The AI's reply was refused, because it contained ${what}. Try again or choose another model.`, "reply"); };
  if (KEYS.test(text)) refuse("something that looks like a secret key");
  if (text.includes(code) || repeats(text, system)) refuse("our instructions to the AI");
  if ([...text.matchAll(LINK)].some(([link]) => isNew(link))) refuse("a link that is not yours");
  if ([...text.matchAll(CODE)].some(([part]) => isNew(part))) refuse("program code");
}

function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(textsOf);
  return [];
}

/** Whether a long run of words of the instructions appears in the reply. */
function repeats(reply: string, instructions: string): boolean {
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const said = ` ${words(reply).join(" ")} `;
  const own = words(instructions);
  for (let start = 0; start + RUN_OF_WORDS <= own.length; start++) if (said.includes(` ${own.slice(start, start + RUN_OF_WORDS).join(" ")} `)) return true;
  return false;
}
