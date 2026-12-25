import { Save } from "lucide-react";
import { Button } from "./Button.tsx";
import { Notice } from "./Notice.tsx";

interface Props { label: string; edited: boolean; invalid: boolean; saving: boolean; saved: boolean; error: Error | null; idle: string; onSave(): void }

export function SaveBar({ label, edited, invalid, saving, saved, error, idle, onSave }: Props) {
  return (
    <div className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3 shadow-lg">
      {invalid ? <Notice kind="bad">Fix the marked fields, then save again.</Notice>
        : error ? <Notice kind="bad">{error.message}</Notice>
        : edited ? <p className="text-muted">You have unsaved changes.</p>
        : saved ? <Notice kind="good">Saved.</Notice>
        : <p className="text-muted">{idle}</p>}
      <Button primary icon={Save} busy={saving} disabled={!edited} onClick={onSave}>{label}</Button>
    </div>
  );
}
