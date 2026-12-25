import type { FieldKind, FilledForm, FillInstruction, FillResult } from "@jobpilot/contracts";
import { pause, waitForForm } from "../page/wait.ts";
import { sameText } from "../page/text.ts";
import { scanForm } from "../scan/scan-form.ts";
import { buttons } from "./buttons.ts";
import { checkbox } from "./checkbox.ts";
import { choices } from "./choices.ts";
import { combobox } from "./combobox.ts";
import { attachFile } from "./file.ts";
import { select } from "./select.ts";
import { text } from "./text.ts";
import type { Widget } from "./widget.ts";

const WIDGETS: Record<Exclude<FieldKind, "resume" | "cover_letter" | "file">, Widget> = {
  text, textarea: text, select, combobox, typeahead: combobox, radio: choices, checkboxes: choices, checkbox, buttons,
};
const REDRAW_MS = 60;
/** The forms read an attached resume and fill in fields themselves. Ours must come after that. */
const AFTER_FILES_MS = 700;

/**
 * Fills the given fields. Values are read back only once everything is filled, because filling one field can change
 * another. A field that is missing or holds something else is reported, never ignored.
 */
export async function fillForm(instructions: FillInstruction[]): Promise<FilledForm> {
  await waitForForm();
  const find = (key: string) => scanForm().find(({ field }) => field.key === key);
  const attached = new Map<string, () => string>();
  for (const { key, file } of instructions) {
    const found = file && find(key);
    if (found) attached.set(key, await attachFile(found, file));
  }
  if (attached.size) await pause(AFTER_FILES_MS);

  const others = instructions.filter(({ file }) => !file);
  for (const { key, values = [] } of others) {
    const found = find(key);
    if (!found) continue;
    await widgetFor(found.field.kind)?.fill(found, values);
    await pause(REDRAW_MS);
  }

  const now = scanForm();
  const results = instructions.map(({ key, values = [], file }): FillResult => {
    if (file) return result(key, attached.get(key)?.() ?? "", (actual) => actual === file.name);
    const found = now.find(({ field }) => field.key === key);
    const widget = found && widgetFor(found.field.kind);
    if (!widget) return { key, ok: false, actual: "" };
    const actual = widget.read(found);
    return result(key, actual.join(", "), () => (widget.accepts ?? sameValues)(values, actual));
  });
  return { results, fields: now.map(({ field }) => field) };
}

const result = (key: string, actual: string, isRight: (actual: string) => boolean): FillResult => ({ key, ok: isRight(actual), actual });
const widgetFor = (kind: FieldKind): Widget | undefined => (WIDGETS as Partial<Record<FieldKind, Widget>>)[kind];
const sameValues = (wanted: string[], actual: string[]) => wanted.length === actual.length && wanted.every((value) => actual.some((text) => sameText(text, value)));
