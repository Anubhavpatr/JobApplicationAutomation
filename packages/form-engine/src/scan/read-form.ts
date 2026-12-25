import type { FormField } from "@jobpilot/contracts";
import { closeList, openList } from "../fill/list.ts";
import { waitForForm } from "../page/wait.ts";
import { clean } from "../page/text.ts";
import { scanForm } from "./scan-form.ts";

/** Lists every field. Dropdowns are opened for a moment, because their options only exist while they are open. */
export async function readForm(): Promise<FormField[]> {
  await waitForForm();
  const found = scanForm();
  for (const { field, controls: [input] } of found) {
    if (field.kind !== "combobox") continue;
    field.options = (await openList(input)).map((option) => clean(option.textContent)).filter(Boolean);
    await closeList(input);
    if (!field.options.length) field.kind = "typeahead";
  }
  return found.map(({ field }) => field);
}
