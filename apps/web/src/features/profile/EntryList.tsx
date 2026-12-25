import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import type { ErrorOf } from "../../lib/use-form.ts";
import { LinesField } from "./LinesField.tsx";

export interface EntryField { key: string; label: string; hint?: string; lines?: boolean }
interface Props<T> { title: string; single: string; fields: EntryField[]; entries: T[]; errorOf: ErrorOf; create(): T; onChange(entries: T[]): void }

export function EntryList<T extends object>({ title, single, fields, entries, errorOf, create, onChange }: Props<T>) {
  const update = (index: number, key: string, value: string | string[]) => onChange(entries.map((entry, i) => (i === index ? { ...entry, [key]: value } : entry)));
  return (
    <Panel title={title} action={<Button icon={Plus} onClick={() => onChange([...entries, create()])}>Add {single}</Button>}>
      {!entries.length && <p className="text-muted">None yet.</p>}
      {entries.map((entry, index) => {
        const values = entry as Record<string, string | string[]>;
        const name = [values[fields[0].key], values[fields[1].key]].filter((value) => typeof value === "string" && value).join(", ") || `New ${single}`;
        return (
          <div key={(values.id as string) ?? index} role="group" aria-label={name} className="grid gap-4 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold">{name}</h3>
              <Button icon={Trash2} aria-label={`Remove ${name}`} onClick={() => onChange(entries.filter((_, i) => i !== index))}>Remove</Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {fields.filter((field) => !field.lines).map(({ key, label, hint }) => (
                <TextField key={key} label={label} hint={hint} value={values[key] as string} error={errorOf(`${index}.${key}`)} onChange={(value) => update(index, key, value)} />
              ))}
            </div>
            {fields.filter((field) => field.lines).map(({ key, label }) => (
              <LinesField key={key} label={label} hint="One point per line." value={values[key] as string[]} onChange={(value) => update(index, key, value)} />
            ))}
          </div>
        );
      })}
    </Panel>
  );
}
