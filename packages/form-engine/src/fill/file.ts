import type { FillInstruction } from "@jobpilot/contracts";
import { waitFor } from "../page/wait.ts";
import type { FoundField } from "../scan/scan-form.ts";

const ACCEPT_TIMEOUT_MS = 5_000;

/**
 * Attaches a file and waits until the form shows its name. Some forms then replace the file input, so a later scan
 * would not find it, and the name has to be read from the question itself.
 */
export async function attachFile({ controls, question }: FoundField, file: NonNullable<FillInstruction["file"]>): Promise<() => string> {
  const input = controls[0] as HTMLInputElement;
  const bytes = Uint8Array.from(atob(file.base64), (character) => character.charCodeAt(0));
  const transfer = new DataTransfer();
  transfer.items.add(new File([bytes], file.name, { type: file.type }));
  input.files = transfer.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  const attached = () => {
    if (input.isConnected && input.files?.[0]?.name === file.name) return file.name;
    return question?.isConnected && question.textContent?.includes(file.name) ? file.name : "";
  };
  await waitFor(attached, ACCEPT_TIMEOUT_MS);
  return attached;
}
